import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../../hooks/useAuth";
import { staffRequestError } from "../../../../utils/staffSchedule";
import * as api from "../api/portfolioApi";
import { mergePosts } from "../utils/portfolioHelpers";

const PortfolioContext = createContext(null);

export function StaffPortfolioProvider({ children }) {
  const { signOut } = useAuth();
  const [posts, setPosts] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);
  const mounted = useRef(true);
  const request = useRef({ id: 0, controller: null });
  const action = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current.controller?.abort();
      action.current?.abort();
    };
  }, []);

  const handleError = useCallback(async (reason) => {
    if (reason?.response?.status === 401) {
      try { await signOut(); } catch { /* Preserve the visible session error. */ }
    }
    return staffRequestError(reason);
  }, [signOut]);

  const load = useCallback(async (page = 1, afterWrite = false) => {
    if (action.current && !afterWrite) return;
    request.current.controller?.abort();
    const controller = new AbortController();
    const id = request.current.id + 1;
    request.current = { id, controller };
    setLoading(true);
    setError(null);
    try {
      const result = await api.getPosts(page, controller.signal);
      if (!mounted.current || controller.signal.aborted || request.current.id !== id) return;
      setPosts((previous) => page === 1 ? result.posts : mergePosts(previous, result.posts));
      setPagination(result.pagination);
      setLoaded(true);
    } catch (reason) {
      if (!mounted.current || controller.signal.aborted || request.current.id !== id) return;
      const message = await handleError(reason);
      if (mounted.current && request.current.id === id) setError(message);
    } finally {
      if (mounted.current && request.current.id === id) setLoading(false);
    }
  }, [handleError]);

  const refresh = useCallback(() => load(1), [load]);

  // Lock synchronously so double taps cannot send the same write twice.
  const mutate = useCallback(async (label, operation, applyResult) => {
    if (action.current) return false;
    const controller = new AbortController();
    action.current = controller;
    request.current.controller?.abort();
    request.current.id += 1;
    setLoading(false);
    setBusy(label);
    setActionError(null);
    try {
      const result = await operation(controller.signal);
      if (mounted.current && !controller.signal.aborted) applyResult?.(result);
      // Keep the write locked while the refreshed gallery is being fetched.
      if (mounted.current && !controller.signal.aborted) await load(1, true);
      return true;
    } catch (reason) {
      if (mounted.current && !controller.signal.aborted) {
        const message = await handleError(reason);
        if (mounted.current) setActionError(message);
      }
      return false;
    } finally {
      action.current = null;
      if (mounted.current) setBusy(null);
    }
  }, [handleError, load]);

  return <PortfolioContext.Provider value={{
    posts, pagination, loading, loaded, error, actionError, busy, refresh,
    clearActionError: () => setActionError(null),
    loadMore: () => !loading && pagination && pagination.page < pagination.totalPages && load(pagination.page + 1),
    publish: (caption, assets, uploaded) => mutate("Publishing post", async (signal) => {
      // Retain successful uploads in the composer if publishing fails.
      if (!uploaded.current) uploaded.current = await api.uploadPhotos(assets, signal);
      return api.createPost(caption, uploaded.current, signal);
    }, (post) => setPosts((previous) => [post, ...previous.filter((item) => item.id !== post.id)])),
    edit: (id, caption) => mutate("Saving caption", (signal) => api.updatePost(id, caption, signal), (post) => setPosts((previous) => previous.map((item) => item.id === id ? post : item))),
    archive: (id) => mutate("Archiving post", (signal) => api.archivePost(id, signal), () => setPosts((previous) => previous.map((item) => item.id === id ? { ...item, status: "ARCHIVED", isArchived: true } : item))),
    remove: (id) => mutate("Deleting post", (signal) => api.deletePost(id, signal), () => setPosts((previous) => previous.filter((item) => item.id !== id))),
  }}>{children}</PortfolioContext.Provider>;
}

export function useStaffPortfolio() {
  const context = useContext(PortfolioContext);
  if (!context) throw new Error("useStaffPortfolio must be used inside StaffPortfolioProvider.");
  return context;
}
