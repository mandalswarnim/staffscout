"use client";
import { useInView } from "./hooks.ts";

// Fades and lifts its children in the first time they scroll into view.
export default function Reveal({ children, as: Tag = "div", className = "", delay = 0 }: { children: React.ReactNode; as?: "div" | "section" | "li" | "header"; className?: string; delay?: number }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15, true);
  return (
    <Tag ref={ref as never} className={`rv${inView ? " is-in" : ""} ${className}`.trim()} style={{ "--d": `${delay}ms` } as React.CSSProperties}>
      {children}
    </Tag>
  );
}
