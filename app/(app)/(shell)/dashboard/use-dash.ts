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
  let lastRequest = -Infinity;
  let pending: AbortController | undefined;
  let dirty = true;
  let version = 0;
  let snapshot = { data: null as DashData | null, failed: false };
  let content = "null";
  let tag = ""; // of the server's copy in `snapshot`; cleared when the page changes it itself

  function publish(data: DashData | null, failed: boolean) {
    const next = JSON.stringify(data);
    if (next === content && failed === snapshot.failed) return;
    snapshot = { data: next === content ? snapshot.data : data, failed };
    content = next;
    listeners.forEach((notify) => notify());
  }

  async function reload() {
    if (!key || !listeners.size) return;
    if (typeof document !== "undefined" && document.hidden) {
      dirty = true;
      return;
    }
    dirty = false;
    lastRequest = Date.now();
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const current = ++version;
    try {
      const response = await request("/api/dashboard", {
        cache: "no-store",
        headers: tag ? { "If-None-Match": tag } : undefined,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
      });
      if (current !== version) return;
      if (response.status === 304) return publish(snapshot.data, false);
      if (!response.ok) {
        const noPlan = response.status === 402; // the plan ended while the page was open
        const denied = noPlan || response.status === 401 || response.status === 403;
        if (denied) tag = "";
        publish(denied ? null : snapshot.data, true);
        if (noPlan && typeof location !== "undefined") location.assign("/settings/billing");
        return;
      }
      const data: DashData = await response.json();
      if (current !== version) return;
      tag = response.headers?.get("etag") ?? "";
      publish(data, false);
    } catch {
      if (current === version) publish(snapshot.data, true);
    } finally {
      if (pending === controller) pending = undefined;
    }
  }

  // No idle polling. Pick up teammate changes on return or during use.
  function refreshIfStale(event: Event) {
    const returning = event.type === "focus" || event.type === "visibilitychange" || event.type === "online";
    const age = Date.now() - lastRequest;
    if (!pending && (dirty || age >= (returning || snapshot.failed ? 30_000 : 120_000))) void reload();
  }
  const events = ["focus", "online", "pointerdown", "keydown", "scroll"];

  function subscribe(notify: () => void) {
    if (!key) return () => {};
    listeners.add(notify);
    if (listeners.size === 1) {
      void reload();
      for (const event of events) window.addEventListener(event, refreshIfStale, { passive: true });
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", refreshIfStale);
      window.addEventListener(CHANGED, reload);
    }
    return () => {
      if (!listeners.delete(notify)) return;
      if (listeners.size) return;
      ++version;
      pending?.abort();
      pending = undefined;
      for (const event of events) window.removeEventListener(event, refreshIfStale);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", refreshIfStale);
      window.removeEventListener(CHANGED, reload);
    };
  }

  function setData(value: SetStateAction<DashData | null>) {
    ++version;
    tag = "";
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
