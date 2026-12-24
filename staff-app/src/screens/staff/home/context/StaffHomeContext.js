import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../../hooks/useAuth";
import {
  getHomeProfile, getHomeDashboard, getHomeAppointments, getHomeEarnings,
  getHomeNotifications, markAllHomeNotificationsRead, updateHomeBookingStatus,
  checkInHomeStaff, checkOutHomeStaff, updateHomeAvailability,
} from "../api/homeApi";
import {
  getHomeDateKey, getHomeErrorMessage, normalizeHomeProfile, normalizeHomeDashboard,
  normalizeHomeAppointments, normalizeHomeEarnings, normalizeHomeNotifications,
} from "../utils/homeAdapters";

const StaffHomeContext = createContext(null);
const emptyData = { profile: null, dashboard: null, appointments: null, earnings: null, notifications: null };

export function StaffHomeProvider({ children }) {
  const { user, signOut } = useAuth();
  const branchId = user?.salonId;
  const [data, setData] = useState(emptyData);
  const [errors, setErrors] = useState({});
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingBookingId, setUpdatingBookingId] = useState(null);
  const [busyAction, setBusyAction] = useState(null);
  const [markingNotificationsRead, setMarkingNotificationsRead] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [loadedDate, setLoadedDate] = useState(null);
  const request = useRef({ id: 0, controller: null, promise: null });
  const loaded = useRef(false);
  const lastDate = useRef(null);
  const mounted = useRef(true);
  const bookingBusy = useRef(false);
  const notificationsBusy = useRef(false);
  const notificationVersion = useRef(0);
  const signingOut = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current.controller?.abort();
      request.current = { id: request.current.id + 1, controller: null, promise: null };
    };
  }, []);

  const handleUnauthorized = useCallback(async (error) => {
    if (error.response?.status !== 401 || signingOut.current) return;
    signingOut.current = true;
    try {
      await signOut();
    } catch {
      if (mounted.current) setActionMessage("Your session expired. Please sign out and sign in again.");
    } finally {
      signingOut.current = false;
    }
  }, [signOut]);

  const loadHomeData = useCallback(({ force = false } = {}) => {
    if (request.current.promise && !force) return request.current.promise;
    request.current.controller?.abort();
    const controller = new AbortController();
    const id = request.current.id + 1;
    const dateKey = getHomeDateKey();
    const readNotificationVersion = notificationVersion.current;
    request.current = { id, controller, promise: null };
    setInitialLoading(!loaded.current);
    setRefreshing(loaded.current);

    // Do not carry yesterday's figures into a new day while refreshing.
    if (lastDate.current && lastDate.current !== dateKey) {
      setData((previous) => ({ ...previous, dashboard: null, appointments: null, earnings: null }));
    }
    const tasks = [
      { key: "profile", run: () => getHomeProfile(controller.signal), normalize: normalizeHomeProfile },
      { key: "dashboard", run: () => getHomeDashboard(controller.signal, branchId), normalize: normalizeHomeDashboard },
      { key: "appointments", run: () => getHomeAppointments(dateKey, controller.signal, branchId), normalize: (items) => normalizeHomeAppointments(items, dateKey) },
      { key: "earnings", run: () => getHomeEarnings(controller.signal), normalize: normalizeHomeEarnings },
      { key: "notifications", run: () => getHomeNotifications(controller.signal), normalize: normalizeHomeNotifications },
    ];
    const promise = (async () => {
      const results = await Promise.allSettled(tasks.map(async (task) => task.normalize(await task.run())));
      if (!mounted.current || controller.signal.aborted || request.current.id !== id) return false;
      const unauthorized = results.find((result) => result.status === "rejected" && result.reason.response?.status === 401);
      if (unauthorized) {
        await handleUnauthorized(unauthorized.reason);
        return false;
      }
      const changes = {};
      const nextErrors = {};
      let skippedNotifications = false;
      results.forEach((result, index) => {
        const key = tasks[index].key;
        if (key === "notifications" && (notificationsBusy.current || readNotificationVersion !== notificationVersion.current)) {
          skippedNotifications = true;
          return;
        }
        if (result.status === "fulfilled") changes[key] = result.value;
        else nextErrors[key] = getHomeErrorMessage(result.reason);
      });
      setData((previous) => ({ ...previous, ...changes }));
      setErrors((previous) => ({ ...nextErrors, ...(skippedNotifications ? { notifications: previous.notifications } : {}) }));
      setLoadedDate(dateKey);
      lastDate.current = dateKey;
      loaded.current = true;
      return Object.keys(nextErrors).length === 0;
    })().finally(() => {
      if (mounted.current && request.current.id === id) {
        setInitialLoading(false);
        setRefreshing(false);
        request.current.promise = null;
      }
    });
    request.current.promise = promise;
    return promise;
  }, [handleUnauthorized, branchId]);

  const refreshHome = useCallback(() => {
    setActionMessage(null);
    return loadHomeData();
  }, [loadHomeData]);

  async function changeBookingStatus(bookingId, status) {
    if (bookingBusy.current || refreshing || errors.appointments || errors.dashboard || !data.dashboard || loadedDate !== getHomeDateKey()) return;
    const booking = data.appointments?.find((item) => item.id === bookingId);
    const validStart = status === "CHECKED_IN" && booking?.backendStatus === "CONFIRMED";
    const validComplete = status === "DONE" && ["CHECKED_IN", "IN_PROGRESS"].includes(booking?.backendStatus);
    if (!validStart && !validComplete) return;
    if (validStart && (!data.dashboard.attendance.clockedInAt || data.dashboard.attendance.clockedOutAt)) return;
    if (validStart && data.appointments.some((item) => item.status === "IN_PROGRESS")) return;
    bookingBusy.current = true;
    setUpdatingBookingId(bookingId);
    setBusyAction("booking");
    setActionMessage(null);
    try {
      await updateHomeBookingStatus(bookingId, status);
      if (!mounted.current) return;
      // The write is confirmed even if the subsequent refresh fails.
      setData((previous) => ({ ...previous, dashboard: null, appointments: previous.appointments?.map((item) => item.id === bookingId
        ? { ...item, backendStatus: status, status: status === "DONE" ? "COMPLETED" : "IN_PROGRESS", label: status === "DONE" ? "Completed" : "In service", tone: status === "DONE" ? "green" : "amber" }
        : item) ?? null }));
      const refreshed = await loadHomeData({ force: true });
      if (mounted.current && !refreshed) setActionMessage("Booking updated. Some Home information could not refresh; please retry.");
    } catch (error) {
      await handleUnauthorized(error);
      if (mounted.current) setActionMessage(getHomeErrorMessage(error));
    } finally {
      bookingBusy.current = false;
      if (mounted.current) { setUpdatingBookingId(null); setBusyAction(null); }
    }
  }

  async function saveLiveState(action, send) {
    if (bookingBusy.current || refreshing || !data.dashboard || errors.dashboard) return;
    bookingBusy.current = true;
    setBusyAction(action);
    setActionMessage(null);
    try {
      await send();
      if (!mounted.current) return;
      setData((previous) => ({ ...previous, dashboard: null }));
      const refreshed = await loadHomeData({ force: true });
      if (mounted.current && !refreshed) setActionMessage("Your change was saved. Refresh Home to retrieve the latest state.");
    } catch (error) {
      await handleUnauthorized(error);
      if (mounted.current) setActionMessage(getHomeErrorMessage(error));
    } finally {
      bookingBusy.current = false;
      if (mounted.current) setBusyAction(null);
    }
  }

  async function markNotificationsRead() {
    if (notificationsBusy.current || !data.notifications?.some((item) => !item.isRead)) return;
    notificationsBusy.current = true;
    notificationVersion.current += 1;
    setMarkingNotificationsRead(true);
    setActionMessage(null);
    try {
      const notifications = normalizeHomeNotifications(await markAllHomeNotificationsRead());
      if (mounted.current) {
        setData((previous) => ({ ...previous, notifications }));
        setErrors((previous) => ({ ...previous, notifications: null }));
      }
    } catch (error) {
      await handleUnauthorized(error);
      if (mounted.current) setActionMessage(getHomeErrorMessage(error));
    } finally {
      notificationVersion.current += 1;
      notificationsBusy.current = false;
      if (mounted.current) setMarkingNotificationsRead(false);
    }
  }

  const appointments = data.appointments;
  const currentAppointment = appointments?.find((item) => item.status === "IN_PROGRESS");
  const nextAppointment = appointments?.find((item) => item.status === "CONFIRMED") || appointments?.find((item) => item.status === "PENDING");
  const upcomingCount = appointments === null ? null : appointments.filter((item) => item.status === "CONFIRMED" || item.status === "PENDING").length;

  return (
    <StaffHomeContext.Provider value={{
      ...data, errors, initialLoading, refreshing, loadedDate, updatingBookingId, busyAction,
      servicesToday: appointments === null ? null : appointments.filter((item) => item.status === "COMPLETED").length,
      markingNotificationsRead, actionMessage, currentAppointment,
      featuredAppointment: currentAppointment || nextAppointment,
      upcomingCount,
      hasUnreadNotifications: data.notifications?.some((item) => !item.isRead) || false,
      loadHomeData, refreshHome, markNotificationsRead,
      startService: (id) => changeBookingStatus(id, "CHECKED_IN"),
      completeService: (id) => changeBookingStatus(id, "DONE"),
      checkIn: () => saveLiveState("attendance", () => checkInHomeStaff(branchId)),
      checkOut: () => saveLiveState("attendance", () => checkOutHomeStaff(branchId)),
      changeAvailability: (status) => saveLiveState("availability", () => updateHomeAvailability(status, branchId)),
    }}>
      {children}
    </StaffHomeContext.Provider>
  );
}

export function useStaffHome() {
  const context = useContext(StaffHomeContext);
  if (!context) throw new Error("useStaffHome must be used inside StaffHomeProvider.");
  return context;
}
