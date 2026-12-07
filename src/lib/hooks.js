import { useEffect, useRef, useState } from "react";
import { useApp } from "./context.js";

/** Live document. Returns [data, loading, error]. `null` path = skip. */
export function useDoc(path) {
  const { backend } = useApp();
  const [state, setState] = useState({ data: null, loading: !!path, error: null, path });
  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null, path });
      return;
    }
    setState((s) => (s.path === path ? s : { data: null, loading: true, error: null, path }));
    return backend.watchDoc(
      path,
      (data) => setState({ data, loading: false, error: null, path }),
      (error) => setState({ data: null, loading: false, error, path })
    );
  }, [backend, path]);
  const fresh = state.path === path;
  return [fresh ? state.data : null, fresh ? state.loading : true, fresh ? state.error : null];
}

/** Live collection. Returns [rows, loading]. */
export function useColl(path, opts) {
  const { backend } = useApp();
  const key = JSON.stringify(opts || {});
  const [state, setState] = useState({ rows: [], loading: !!path, key: path + key });
  useEffect(() => {
    if (!path) {
      setState({ rows: [], loading: false, key: path + key });
      return;
    }
    return backend.watchColl(
      path,
      (rows) => setState({ rows, loading: false, key: path + key }),
      JSON.parse(key),
      () => setState({ rows: [], loading: false, key: path + key })
    );
  }, [backend, path, key]);
  const fresh = state.key === path + key;
  return [fresh ? state.rows : [], fresh ? state.loading : true];
}

/**
 * Debounced call for fields that save as you type. A pending call is flushed,
 * not dropped, when the component unmounts (e.g. navigating away mid-word).
 */
export function useDebounced(fn, ms = 600) {
  const timer = useRef();
  const pending = useRef(null);
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current) latest.current(...pending.current);
    },
    []
  );
  return (...args) => {
    clearTimeout(timer.current);
    pending.current = args;
    timer.current = setTimeout(() => {
      pending.current = null;
      latest.current(...args);
    }, ms);
  };
}
