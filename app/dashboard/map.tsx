"use client";
import { useEffect, useRef, useState } from "react";
import { ATTRIBUTION, fit, unworld, view, world, type Pt } from "@/lib/tiles.ts";
import { directions } from "./format.ts";

// Maps drawn as SVG from map tiles: no map library, no inline styles.

/** True once the element has scrolled near the screen, so off-screen cards load no tiles. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return { ref, seen };
}

/** A small fixed map with a pin, for a lead card or the lead page. */
export function MiniMap({ at, label, w = 320, h = 128, zoom = 15 }: { at: Pt; label: string; w?: number; h?: number; zoom?: number }) {
  const { ref, seen } = useSeen<HTMLAnchorElement>();
  const v = view(at, zoom, w, h);
  return (
    <a ref={ref} className="minimap" href={directions(at)} target="_blank" rel="noreferrer" aria-label={`Map of ${label}: open directions`}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        {seen && v.tiles.map((t) => <image key={t.key} href={t.url} x={t.x} y={t.y} width={v.size} height={v.size} />)}
        <circle className="pin__halo" cx={w / 2} cy={h / 2} r="14" />
        <circle className="pin" cx={w / 2} cy={h / 2} r="6" />
      </svg>
      <span className="map__credit">{ATTRIBUTION}</span>
    </a>
  );
}

/** `tag` replaces the score on the pin (the spotlight shows 1, 2, 3). */
export type Marker = Pt & { id: string; label: string; score: number; selected?: boolean; tag?: string };

/** The Map tab: drag to move, buttons to zoom, tap a pin to pick a venue. */
export function LeadMap({ markers, me, onPick }: { markers: Marker[]; me: Pt | null; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 420 });
  const [cam, setCam] = useState<{ centre: Pt; zoom: number } | null>(null);
  const drag = useRef<{ x: number; y: number; at: { x: number; y: number }; moved: boolean } | null>(null);
  const fitKey = markers.map((m) => m.id).join(",");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Frame the venues whenever the list changes.
  useEffect(() => setCam(fit(markers, size.w, size.h)), [fitKey, size.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = cam ?? fit(markers, size.w, size.h);
  const v = view(c.centre, c.zoom, size.w, size.h);
  const zoomBy = (d: number) => setCam({ centre: c.centre, zoom: Math.max(10, Math.min(17, c.zoom + d)) });

  const down = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, at: world(c.centre, c.zoom), moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setCam({ centre: unworld(d.at.x - dx, d.at.y - dy, c.zoom), zoom: c.zoom });
  };
  const up = () => {
    drag.current = null;
  };

  return (
    <div className="bigmap">
      <div className="bigmap__view" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label={`Map of ${markers.length} venues`}>
          {v.tiles.map((t) => <image key={t.key} href={t.url} x={t.x} y={t.y} width={v.size} height={v.size} />)}
          {me && (() => {
            const p = v.place(me);
            return <circle className="me" cx={p.x} cy={p.y} r="7" />;
          })()}
          {[...markers].sort((a, b) => Number(!!a.selected) - Number(!!b.selected)).map((m) => {
            const p = v.place(m);
            return (
              <g
                key={m.id}
                className={`marker${m.selected ? " marker--on" : ""}${m.score >= 60 ? " marker--hot" : ""}`}
                transform={`translate(${p.x} ${p.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${m.label}, score ${m.score}`}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  if (!drag.current?.moved) onPick(m.id);
                  drag.current = null;
                }}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick(m.id)}
              >
                <circle r={m.selected ? 15 : 12} />
                <text dy="4">{m.tag ?? m.score}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="bigmap__zoom">
        <button type="button" className="btn btn--card" onClick={() => zoomBy(1)} aria-label="Zoom in">+</button>
        <button type="button" className="btn btn--card" onClick={() => zoomBy(-1)} aria-label="Zoom out">−</button>
      </div>
      <span className="map__credit">{ATTRIBUTION}</span>
    </div>
  );
}
