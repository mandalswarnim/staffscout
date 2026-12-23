"use client";
import { motion } from "motion/react";
import { BEZIER, DRAW, useDrawOnce, useStill } from "./draw-once.ts";

/** The small line of recent values on a stat card. It draws in from the left once. */
export default function Spark({ id, values }: { id: string; values: number[] }) {
  const [draw] = useDrawOnce("spark:" + id);
  const still = useStill();
  const W = 96;
  const H = 28;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? W / (values.length - 1) : W;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`);
  return (
    <motion.svg
      initial={draw && !still ? { clipPath: "inset(-10% 100% -10% -10%)" } : false}
      animate={{ clipPath: "inset(-10% -10% -10% -10%)" }}
      transition={{ duration: still ? 0 : DRAW, ease: BEZIER }}
      viewBox={`0 0 ${W} ${H}`}
      className="h-7 w-24 shrink-0 overflow-visible text-chart-1 max-sm:hidden"
      aria-hidden="true"
    >
      <polyline points={`0,${H} ${pts.join(" ")} ${W},${H}`} className="fill-current opacity-10" stroke="none" />
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </motion.svg>
  );
}
