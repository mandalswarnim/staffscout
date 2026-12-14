"use client";
import type { Stat } from "@/lib/stats.ts";
import { useInView, usePrefersReducedMotion, useTween } from "./hooks.ts";

// Live aggregate counters once they are worth showing; until then, plain facts about the product.
const FACTS = [
  { big: "14 days", small: "of London job ads, checked on every search" },
  { big: "0–99", small: "urgency score for every venue" },
  { big: "< 70", small: "words in every pitch it writes" },
  { big: "0", small: "apps to install. It lives in iMessage" },
];

export default function Counters({ stats }: { stats: Stat[] }) {
  const [ref, inView] = useInView<HTMLDListElement>(0.4, true);
  const reduced = usePrefersReducedMotion();
  if (stats.length === 0) {
    return (
      <dl className="strip" ref={ref}>
        {FACTS.map((f, i) => (
          <div key={f.big} className={`strip__item rv${inView ? " is-in" : ""}`} style={{ "--d": `${i * 90}ms` } as React.CSSProperties}>
            <dt>{f.small}</dt>
            <dd>{f.big}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className="strip strip--live" ref={ref}>
      {stats.map((s, i) => (
        <Counter key={s.key} stat={s} on={inView} reduced={reduced} delay={i * 90} />
      ))}
    </dl>
  );
}

function Counter({ stat, on, reduced, delay }: { stat: Stat; on: boolean; reduced: boolean; delay: number }) {
  const n = useTween(on ? stat.value : 0, 1800, reduced);
  return (
    <div className={`strip__item rv${on ? " is-in" : ""}`} style={{ "--d": `${delay}ms` } as React.CSSProperties}>
      <dt>{stat.label}</dt>
      <dd>{n.toLocaleString("en-GB")}</dd>
    </div>
  );
}
