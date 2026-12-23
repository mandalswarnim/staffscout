"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { EASE } from "./motion.ts";

// Figures and charts draw in the first time they are shown, then rest until the app is reloaded.

/** Seconds for a figure to count up or a chart to draw in. */
export const DRAW = 0.6;
/** The shared easing in the two shapes Motion and Recharts ask for. */
export const BEZIER: [number, number, number, number] = [...EASE];
export const CSS_BEZIER: `cubic-bezier(${number},${number},${number},${number})` = `cubic-bezier(${BEZIER[0]},${BEZIER[1]},${BEZIER[2]},${BEZIER[3]})`;
const drawn = new Set<string>();

/** Whether to draw this one in, and a way to say the drawing has finished. */
export function useDrawOnce(id: string) {
  const [draw, setDraw] = useState(() => !drawn.has(id));
  useEffect(() => {
    drawn.add(id);
  }, [id]);
  return [draw, useCallback(() => setDraw(false), [])] as const;
}

const QUERY = "(prefers-reduced-motion: reduce)";
function watch(notify: () => void) {
  const media = matchMedia(QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/** True when the member has asked for less movement. */
export function useStill() {
  return useSyncExternalStore(watch, () => matchMedia(QUERY).matches, () => false);
}
