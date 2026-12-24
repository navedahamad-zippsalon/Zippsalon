import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../../hooks/useAuth";
import { staffRequestError } from "../../../../utils/staffSchedule";
import { getStaffEarnings, getStaffCommissions } from "../api/earningsApi";

const EarningsContext = createContext(null);

export function StaffEarningsProvider({ children }) {
  const { signOut } = useAuth();
  const [earnings, setEarnings] = useState(null);
  const [commissions, setCommissions] = useState(null);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("today");
  const request = useRef({ id: 0, controller: null });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current.controller?.abort(); request.current.id += 1; };
  }, []);

  const refresh = useCallback(async () => {
    request.current.controller?.abort();
    const controller = new AbortController();
    const id = request.current.id + 1;
    request.current = { id, controller };
    setLoading(true);
    setErrors({});
    const results = await Promise.allSettled([getStaffEarnings(controller.signal), getStaffCommissions(controller.signal)]);
    if (!mounted.current || controller.signal.aborted || request.current.id !== id) return;
    const nextErrors = {};
    results.forEach((result, index) => {
      const key = index === 0 ? "earnings" : "commissions";
      const setter = index === 0 ? setEarnings : setCommissions;
      if (result.status === "fulfilled") setter(result.value);
      else {
        // Clear failed sections so old balances cannot appear to be current.
        setter(null);
        nextErrors[key] = staffRequestError(result.reason);
      }
    });
    setErrors(nextErrors);
    setLoading(false);
    if (results.some((result) => result.status === "rejected" && result.reason?.response?.status === 401)) {
      try { await signOut(); } catch { /* Keep the session error visible if secure token removal fails. */ }
    }
  }, [signOut]);

  return <EarningsContext.Provider value={{ earnings, commissions, errors, loading, period, setPeriod, refresh }}>{children}</EarningsContext.Provider>;
}

export function useStaffEarnings() {
  const context = useContext(EarningsContext);
  if (!context) throw new Error("useStaffEarnings must be used inside StaffEarningsProvider.");
  return context;
}
