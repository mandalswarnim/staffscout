"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { animate } from "motion/react";
import { BEZIER, DRAW, useDrawOnce } from "./draw-once.ts";

/** A figure that counts up from 0 the first time, then from its old value when it changes. */
export default function CountUp({ id, value }: { id: string; value: number }) {
  const [first] = useDrawOnce("figure:" + id);
  const at = useRef(first ? 0 : value);
  // The server and the first client render both show the real number.
  const [step, setStep] = useState({ shown: value, from: value });

  useLayoutEffect(() => {
    const from = Math.round(at.current);
    if (from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      at.current = value;
      setStep({ shown: value, from: value });
      return;
    }
    setStep({ shown: from, from });
    const run = animate(from, value, {
      duration: DRAW,
      ease: BEZIER,
      onUpdate: (n) => {
        at.current = n;
        setStep({ shown: Math.round(n), from });
      },
    });
    return () => run.stop();
  }, [value]);

  if (step.shown === value) return value;
  // Hold the width of the longer number, and read out only the final one.
  const widest = String(step.from).length > String(value).length ? step.from : value;
  return (
    <span className="inline-grid *:col-start-1 *:row-start-1">
      <span className="sr-only">{value}</span>
      <span className="invisible" aria-hidden="true">{widest}</span>
      <span aria-hidden="true">{step.shown}</span>
    </span>
  );
}
