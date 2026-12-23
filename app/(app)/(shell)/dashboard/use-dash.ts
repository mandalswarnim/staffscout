"use client";
import { createContext, useContext, useSyncExternalStore, type SetStateAction } from "react";
import type { DashData } from "./types.ts";

export const CHANGED = "staffscout:changed";
export const changed = () => window.dispatchEvent(new Event(CHANGED));

export function dashKey(org?: string | null, user?: string | null) {
  return org && user ? org + ":" + user : null;
}

export function createDashStore(key: string | null, request = fetch) {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval>;
  let version = 0;
  let snapshot = { data: null as DashData | null, failed: false };
  let content = "null";

  function publish(data: DashData | null, failed: boolean) {
    const next = JSON.stringify(data);
    if (next === content && failed === snapshot.failed) return;
    snapshot = { data: next === content ? snapshot.data : data, failed };
    content = next;
    listeners.forEach((notify) => notify());
  }

  async function reload() {
    if (!key || !listeners.size) return;
    const current = ++version;
    try {
      const response = await request("/api/dashboard", { cache: "no-store" });
      if (current !== version) return;
      if (!response.ok) {
        const denied = response.status === 401 || response.status === 403;
        publish(denied ? null : snapshot.data, true);
        return;
      }
      const data: DashData = await response.json();
      if (current === version) publish(data, false);
    } catch {
      if (current === version) publish(snapshot.data, true);
    }
  }

  function subscribe(notify: () => void) {
    if (!key) return () => {};
    listeners.add(notify);
    if (listeners.size === 1) {
      void reload();
      timer = setInterval(reload, 8000);
      window.addEventListener(CHANGED, reload);
    }
    return () => {
      if (!listeners.delete(notify)) return;
      if (listeners.size) return;
      ++version;
      clearInterval(timer);
      window.removeEventListener(CHANGED, reload);
    };
  }

  function setData(value: SetStateAction<DashData | null>) {
    ++version;
    publish(typeof value === "function" ? value(snapshot.data) : value, snapshot.failed);
  }

  return { subscribe, read: () => snapshot, reload, setData };
}

export const DashContext = createContext<ReturnType<typeof createDashStore> | null>(null);

export function useDash() {
  const store = useContext(DashContext);
  if (!store) throw new Error("Missing DashProvider");
  const state = useSyncExternalStore(store.subscribe, store.read, store.read);
  return { ...state, reload: store.reload, setData: store.setData };
}
