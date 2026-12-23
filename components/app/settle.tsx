"use client";
import { useLayoutEffect, useRef, type ComponentProps, type Ref } from "react";
import { motion, useIsPresent } from "motion/react";
import { TableRow } from "@/components/ui/table.tsx";
import { BEZIER } from "./draw-once.ts";
import { FAST, MOVE } from "./motion.ts";

// Lists that settle into a new order: items glide to their places and removed ones fade out.
// Position only, so text is never stretched.

export const glide = { layout: { duration: MOVE, ease: BEZIER } };
// A leaving item drops beneath the ones closing up, so their text never overlaps. Its list needs
// `isolate`, and the items closing up need a solid background.
export const fadeOut = { opacity: 0, zIndex: -1, transition: { duration: FAST, ease: BEZIER, zIndex: { duration: 0 } } };

/** Props for one motion item. `order` changes only when the list's order does. */
export const settle = (order: string, on: boolean) =>
  on ? { layout: "position" as const, layoutDependency: order, exit: fadeOut, transition: glide } : {};

const Row = motion.create(TableRow);

/** A table row that can settle. A leaving row keeps its column widths while it fades. */
export function SettleRow({ ref, ...props }: ComponentProps<typeof Row> & { ref?: Ref<HTMLTableRowElement> }) {
  const present = useIsPresent();
  const node = useRef<HTMLTableRowElement | null>(null);
  useLayoutEffect(() => {
    for (const cell of node.current?.cells ?? []) {
      if (present) cell.dataset.width = String(cell.getBoundingClientRect().width);
      else cell.style.width = cell.dataset.width + "px";
    }
  });
  return (
    <Row
      {...props}
      ref={(tr: HTMLTableRowElement | null) => {
        node.current = tr;
        if (typeof ref === "function") ref(tr);
        else if (ref) ref.current = tr;
      }}
    />
  );
}
