import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../../hooks/useAuth";
import { normalizeStaffSchedule, staffDateKey, staffRequestError, canChangeStaffSlot, canStartStaffBooking } from "../../../../utils/staffSchedule";
import { getSchedule, updateScheduleSlot, startScheduleService, completeScheduleService } from "../api/scheduleApi";
import { isDateKey } from "../utils/dateHelpers";

const ScheduleContext = createContext(null);

export function StaffScheduleProvider({ children }) {
  const { user, signOut } = useAuth();
  const branchId = user?.salonId;
  const [selectedDate, setSelectedDate] = useState(staffDateKey());
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [filter, setFilter] = useState("all");
  const selectedRef = useRef(selectedDate);
  const scheduleRef = useRef(null);
  const request = useRef({ id: 0, promise: null, controller: null, date: null });
  const mounted = useRef(true);
  const busy = useRef(false);
  const signingOut = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current.controller?.abort();
      request.current = { id: request.current.id + 1, promise: null, controller: null, date: null };
    };
  }, []);

  const handleError = useCallback(async (failure) => {
    if (failure.response?.status === 401 && !signingOut.current) {
      signingOut.current = true;
      try { await signOut(); } catch { /* The request error remains visible if token removal fails. */ }
      finally { signingOut.current = false; }
    }
    return staffRequestError(failure);
  }, [signOut]);

  const loadSchedule = useCallback((date, force = false) => {
    if (request.current.promise && request.current.date === date && !force) return request.current.promise;
    request.current.controller?.abort();
    const controller = new AbortController();
    const id = request.current.id + 1;
    request.current = { id, date, controller, promise: null };
    setLoading(true);
    setError(null);
    if (scheduleRef.current?.date !== date) {
      scheduleRef.current = null;
      setSchedule(null);
    }
    const promise = (async () => {
      try {
        const nextSchedule = normalizeStaffSchedule(await getSchedule(date, branchId, controller.signal));
        if (nextSchedule.date !== date) throw new Error("The server returned a different schedule date.");
        if (!mounted.current || controller.signal.aborted || request.current.id !== id || selectedRef.current !== date) return false;
        scheduleRef.current = nextSchedule;
        setSchedule(nextSchedule);
        return true;
      } catch (failure) {
        if (!mounted.current || controller.signal.aborted || request.current.id !== id) return false;
        const message = await handleError(failure);
        if (mounted.current && request.current.id === id) setError(message);
        return false;
      } finally {
        if (mounted.current && request.current.id === id) {
          setLoading(false);
          request.current.promise = null;
        }
      }
    })();
    request.current.promise = promise;
    return promise;
  }, [branchId, handleError]);

  const selectDate = useCallback((date) => {
    if (!isDateKey(date) || date === selectedRef.current) return;
    selectedRef.current = date;
    setSelectedDate(date);
    setFilter("all");
    setActionMessage(null);
    if (scheduleRef.current?.date !== date) {
      request.current.controller?.abort();
      request.current = { id: request.current.id + 1, promise: null, controller: null, date: null };
      setLoading(true);
      scheduleRef.current = null;
      setSchedule(null);
    }
  }, []);

  const refreshSchedule = useCallback(() => {
    setActionMessage(null);
    return loadSchedule(selectedRef.current);
  }, [loadSchedule]);

  async function saveAction(slotId, action, notes) {
    const current = scheduleRef.current;
    if (busy.current || loading || error || !current || current.date !== selectedRef.current) return;
    const slot = current.slots.find((item) => item.slotId === slotId);
    if (!slot) return;
    if (action === "slot" && !canChangeStaffSlot(slot, current)) return;
    if (action === "start" && (!canStartStaffBooking(slot, current.availability, current.date, current.timezone)
      || current.slots.some((item) => item.status === "IN_PROGRESS"))) return;
    if (action === "complete" && !["CHECKED_IN", "IN_PROGRESS"].includes(slot.backendStatus)) return;
    busy.current = true;
    setBusyId(slotId);
    setActionMessage(null);
    try {
      if (action === "slot") await updateScheduleSlot(slot.slotId, !slot.isEnabled);
      else if (action === "start") await startScheduleService(slot.bookingId);
      else await completeScheduleService(slot.bookingId, notes);
      if (!mounted.current) return;
      // Keep the current schedule on screen while the fresh one loads (controls stay
      // disabled via busyId/loading). Clearing it made the page flash a spinner and
      // jump back to the top after every block/open or service action.
      const refreshed = await loadSchedule(selectedRef.current, true);
      if (mounted.current && !refreshed) setActionMessage("Your change was saved. Refresh to retrieve the latest schedule.");
    } catch (failure) {
      const message = await handleError(failure);
      if (mounted.current) setActionMessage(message);
    } finally {
      busy.current = false;
      if (mounted.current) setBusyId(null);
    }
  }

  return (
    <ScheduleContext.Provider value={{
      selectedDate, schedule, loading, error, actionMessage, busyId, filter, setFilter,
      selectDate, loadSchedule, refreshSchedule,
      toggleSlot: (id) => saveAction(id, "slot"),
      startService: (id) => saveAction(id, "start"),
      completeService: (id, notes) => saveAction(id, "complete", notes),
    }}>{children}</ScheduleContext.Provider>
  );
}

export function useStaffSchedule() {
  const context = useContext(ScheduleContext);
  if (!context) throw new Error("useStaffSchedule must be inside StaffScheduleProvider.");
  return context;
}
