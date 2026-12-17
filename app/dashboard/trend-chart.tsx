"use client";
import { useEffect, useRef, useState } from "react";
import type { Day } from "@/lib/overview.ts";

// Venues needing staff per day: a stacked column per day (hiring, new opening, events).
// Hover, tap or focus a day for its numbers. Colours are validated for colour-blind readers;
// the legend, tooltip and table carry the identity too.

const SERIES = [
  { key: "hiring", label: "Hiring" },
  { key: "new", label: "New opening" },
  { key: "event", label: "Events" },
] as const;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 26, left: 30 };
const GAP = 2;

const total = (d: Day) => d.hiring + d.new + d.event;
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
function niceMax(n: number) {
  if (n <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= n) return m * step;
  return 10 * step;
}

export default function TrendChart({ days }: { days: Day[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = niceMax(Math.max(0, ...days.map(total)));
  const plotW = w - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const band = plotW / days.length;
  const barW = Math.min(24, band * 0.62);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const empty = days.every((d) => total(d) === 0);
  const a = active == null ? null : days[active];

  return (
    <figure className="trend">
      <figcaption className="trend__head">
        <h2 className="trend__title">Venues that need staff, by day</h2>
        <ul className="legend">
          {SERIES.map((s) => (
            <li key={s.key}><span className={`sw sw--${s.key}`} aria-hidden="true" />{s.label}</li>
          ))}
        </ul>
      </figcaption>
      <div className="trend__plot" ref={box} onPointerLeave={() => setActive(null)}>
        <svg width={w} height={H} role="img" aria-label={`Venues that need staff over the last ${days.length} days. ${days.reduce((n, d) => n + total(d), 0)} in all.`}>
          {ticks.map((t) => (
            <g key={t} className="trend__grid">
              <line x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{t}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const cx = PAD.left + band * i + band / 2;
            const x = cx - barW / 2;
            let base = 0;
            const segs = SERIES.map((s) => ({ key: s.key, v: d[s.key] })).filter((s) => s.v > 0);
            return (
              <g key={d.day} className={`trend__col${active != null && active !== i ? " trend__col--dim" : ""}`}>
                {segs.map((s, j) => {
                  const top = j === segs.length - 1;
                  const y0 = y(base);
                  base += s.v;
                  const y1 = y(base) + (top ? 0 : GAP);
                  const h = Math.max(1, y0 - y1);
                  const r = top ? Math.min(4, h, barW / 2) : 0;
                  // Rounded data end, square at the baseline.
                  const path = `M${x},${y0}V${y1 + r}${r ? `Q${x},${y1} ${x + r},${y1}` : ""}H${x + barW - r}${r ? `Q${x + barW},${y1} ${x + barW},${y1 + r}` : ""}V${y0}Z`;
                  return <path key={s.key} className={`seg seg--${s.key}`} d={path} />;
                })}
                {(i % 2 === (days.length - 1) % 2 || band > 44) && (
                  <text className="trend__x" x={cx} y={H - 8} textAnchor="middle">
                    {i === days.length - 1 ? "Today" : new Date(`${d.day}T12:00:00Z`).getUTCDate()}
                  </text>
                )}
                {/* Hit target: the whole day's band, taller than the bar. */}
                <rect
                  className="trend__hit" x={PAD.left + band * i} y={PAD.top} width={band} height={plotH} tabIndex={0}
                  aria-label={`${dayLabel(d.day)}: ${d.hiring} hiring, ${d.new} new openings, ${d.event} with events`}
                  onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                />
              </g>
            );
          })}
          <line className="trend__base" x1={PAD.left} x2={w - PAD.right} y1={y(0)} y2={y(0)} />
          {a && active != null && (() => {
            const tw = 200;
            const th = 116;
            const cx = PAD.left + band * active + band / 2;
            const tx = Math.min(Math.max(cx - tw / 2, PAD.left), w - PAD.right - tw);
            const ty = Math.max(PAD.top, y(total(a)) - th - 8);
            return (
              <g className="tip" pointerEvents="none">
                <rect x={tx} y={ty} width={tw} height={th} rx="8" />
                <text x={tx + 14} y={ty + 26} className="tip__h">{dayLabel(a.day)}</text>
                {SERIES.map((s, k) => (
                  <g key={s.key}>
                    <rect className={`seg--${s.key}`} x={tx + 12} y={ty + 42 + k * 22} width="10" height="10" rx="2" />
                    <text x={tx + 30} y={ty + 52 + k * 22}>{s.label}</text>
                    <text x={tx + tw - 14} y={ty + 52 + k * 22} textAnchor="end" className="tip__v">{a[s.key]}</text>
                  </g>
                ))}
              </g>
            );
          })()}
        </svg>
        {empty && <p className="trend__empty">Nothing in the last {days.length} days yet. The nightly collection fills this in.</p>}
      </div>
      <details className="trend__table">
        <summary>Show as a table</summary>
        <table className="trend__tbl">
          <thead><tr><th scope="col">Day</th>{SERIES.map((s) => <th key={s.key} scope="col">{s.label}</th>)}<th scope="col">All</th></tr></thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}><th scope="row">{dayLabel(d.day)}</th><td className="fig">{d.hiring}</td><td className="fig">{d.new}</td><td className="fig">{d.event}</td><td className="fig">{total(d)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
