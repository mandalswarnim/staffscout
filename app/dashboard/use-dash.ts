"use client";
import { useCallback, useEffect, useState } from "react";
import type { DashData } from "./types.ts";

/** Fired after anything that changes the agency's venues (a message sent, a stage moved, a chat). */
export const CHANGED = "staffscout:changed";
export const changed = () => window.dispatchEvent(new Event(CHANGED));

/** The member's dashboard data, refreshed every 8 seconds and after any change. */
export function useDash() {
  const [data, setData] = useState<DashData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      fetch("/api/dashboard")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j: DashData) => { setData(j); setFailed(false); })
        .catch(() => setFailed(true)),
    [],
  );
  useEffect(() => {
    load();
    const id = setInterval(load, 8000);
    window.addEventListener(CHANGED, load);
    return () => { clearInterval(id); window.removeEventListener(CHANGED, load); };
  }, [load]);
  return { data, failed, reload: load, setData };
}
