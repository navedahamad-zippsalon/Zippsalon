import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../../hooks/useAuth";
import { staffRequestError } from "../../../../utils/staffSchedule";
import * as api from "../api/profileApi";

const ProfileContext = createContext(null);
const readers = { profile: "getProfile", reviews: "getReviews", attendance: "getAttendance", bank: "getBank" };

export function StaffProfileProvider({ children }) {
  const { signOut } = useAuth();
  const [data, setData] = useState({});
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(null);
  const mounted = useRef(true);
  const requests = useRef({});
  const action = useRef(null);
  const signingOut = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      Object.values(requests.current).forEach((request) => request.abort());
      action.current?.abort();
    };
  }, []);

  const report = useCallback(async (reason) => {
    if (reason?.response?.status === 401 && !signingOut.current) {
      signingOut.current = true;
      try { await signOut(); } catch { /* Retain session feedback if token removal fails. */ }
      finally { signingOut.current = false; }
    }
    return reason?.response ? staffRequestError(reason) : reason.message || "Unable to load or save this information.";
  }, [signOut]);

  const load = useCallback(async (key, afterWrite = false) => {
    if (!mounted.current || (action.current && !afterWrite)) return;
    requests.current[key]?.abort();
    const controller = new AbortController();
    requests.current[key] = controller;
    const current = () => mounted.current && !controller.signal.aborted && requests.current[key] === controller;
    setLoading((previous) => ({ ...previous, [key]: true }));
    setErrors((previous) => ({ ...previous, [key]: null }));
    try {
      const result = await api[readers[key]](controller.signal);
      if (current()) setData((previous) => ({ ...previous, [key]: result }));
    } catch (reason) {
      if (!current()) return;
      const message = await report(reason);
      if (current()) {
        // Hide failed sections rather than presenting old account details as current.
        setData((previous) => ({ ...previous, [key]: undefined }));
        setErrors((previous) => ({ ...previous, [key]: message }));
      }
    } finally {
      if (current()) setLoading((previous) => ({ ...previous, [key]: false }));
    }
  }, [report]);

  const refresh = useCallback(() => load("profile"), [load]);

  const write = useCallback(async (key, label, operation, apply) => {
    if (action.current || !mounted.current) return false;
    const controller = new AbortController();
    action.current = controller;
    requests.current[key]?.abort();
    setLoading((previous) => ({ ...previous, [key]: false }));
    setBusy(label);
    setActionError(null);
    setNotice(null);
    try {
      const result = await operation(controller.signal);
      if (!mounted.current || controller.signal.aborted) return false;
      apply?.(result);
      setErrors((previous) => ({ ...previous, [key]: null }));
      setNotice(label === "Generating QR" ? "UPI QR generated." : label === "Deleting bank details" ? "Bank details deleted." : "Your changes were saved.");
      if (key === "profile") await load("profile", true);
      return true;
    } catch (reason) {
      if (mounted.current && !controller.signal.aborted) {
        const message = await report(reason);
        if (mounted.current) setActionError(message);
      }
      return false;
    } finally {
      action.current = null;
      if (mounted.current) setBusy(null);
    }
  }, [load, report]);

  async function logout() {
    return write("logout", "Signing out", () => signOut());
  }

  return <ProfileContext.Provider value={{
    ...data, loading, errors, busy, actionError, notice, load, refresh, logout,
    clearFeedback: () => { setActionError(null); setNotice(null); },
    savePersonal: (payload) => write("profile", "Saving profile", (signal) => api.updateProfile(payload, signal)),
    saveBank: (payload) => write("bank", "Saving bank details", (signal) => api.saveBank(payload, signal), (bank) => setData((previous) => ({ ...previous, bank }))),
    removeBank: () => write("bank", "Deleting bank details", api.deleteBank, () => setData((previous) => ({ ...previous, bank: null }))),
    generateQr: () => write("bank", "Generating QR", api.generateQr, (qr) => setData((previous) => ({ ...previous, bank: { ...previous.bank, ...qr, hasQrCode: true } }))),
  }}>{children}</ProfileContext.Provider>;
}

export function useStaffProfile() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error("useStaffProfile must be used inside StaffProfileProvider.");
  return context;
}
