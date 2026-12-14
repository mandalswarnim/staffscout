"use client";
import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "./hooks.ts";

// Four steps on the left scroll past a pinned stage on the right; the stage plays the step in view.
const STEPS = [
  {
    k: "Find",
    h: "Every venue in London that’s short-staffed this week.",
    p: "It reads the job ads posted in the last 14 days, throws out recruiters, agencies and guarding firms, and groups what’s left by venue. Hotels, restaurants, events, security.",
    cmd: "hotels hiring chefs",
  },
  {
    k: "Score",
    h: "Ranked by how badly they need people.",
    p: "More open roles, more departments short and fresher ads push a venue up. Big chains with in-house recruiters drop down. You call the top of the list first.",
    cmd: "security in Shoreditch",
  },
  {
    k: "Pitch",
    h: "A pitch that sounds like you, in three seconds.",
    p: "Under 70 words, about their actual vacancies, with your agency’s proof point. It finds the venue’s email and phone too. Send it, edit it, or ask for a call script.",
    cmd: "pitch 1",
  },
  {
    k: "Track",
    h: "The pipeline you’ve been keeping in Excel.",
    p: "Every venue you’ve contacted, booked a meeting with or won, shared with your whole team. Text “won 1” from the pub and it’s in the dashboard.",
    cmd: "pipeline",
  },
];

export default function Story() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="story">
      <ol className="story__steps">
        {STEPS.map((s, i) => (
          <li key={s.k} data-i={i} ref={(el) => { refs.current[i] = el; }} className={`story__step${active === i ? " is-active" : ""}`}>
            <span className="story__k"><span className="fig">0{i + 1}</span> {s.k}</span>
            <h3>{s.h}</h3>
            <p>{s.p}</p>
            <code className="story__cmd">{s.cmd}</code>
            <div className="story__inline" aria-hidden="true"><Scene i={i} on reduced={reduced} /></div>
          </li>
        ))}
      </ol>
      <div className="story__stage" aria-hidden="true">
        <div className="story__glass">
          {STEPS.map((s, i) => (
            <div key={s.k} className={`scene${active === i ? " is-on" : ""}`}>
              <Scene i={i} on={active === i} reduced={reduced} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Scene({ i, on, reduced }: { i: number; on: boolean; reduced: boolean }) {
  if (i === 0) return <FindScene on={on} />;
  if (i === 1) return <ScoreScene on={on} />;
  if (i === 2) return <PitchScene on={on} reduced={reduced} />;
  return <TrackScene on={on} />;
}

// A dotted London with venues lighting up as their ads are found.
const PINS = [
  { x: 52, y: 58, n: "Riverside Grand", r: 3 },
  { x: 40, y: 44, n: "Olive & Ember", r: 2 },
  { x: 28, y: 52, n: "Kensington Park", r: 2 },
  { x: 37, y: 50, n: "Mayfair Events", r: 2 },
  { x: 62, y: 38, n: "Shoreditch Nights", r: 2 },
  { x: 47, y: 30, n: "Copper Kettle", r: 1 },
];
function FindScene({ on }: { on: boolean }) {
  const dots = [];
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < 22; x++) {
      const dx = (x - 10.5) / 10.5, dy = (y - 6.5) / 6.5;
      if (dx * dx + dy * dy * 1.3 < 1) dots.push(<circle key={`${x}-${y}`} cx={x * 4.6 + 2} cy={y * 6.8 + 4} r="0.8" />);
    }
  return (
    <div className={`find${on ? " is-on" : ""}`}>
      <svg viewBox="0 0 100 96" className="find__map">
        <g className="find__dots">{dots}</g>
        <path className="find__river" d="M2 62 C 18 66, 26 54, 38 58 S 56 66, 66 56 S 86 50, 98 58" />
        {PINS.map((p, i) => (
          <g key={p.n} className="find__pin" style={{ "--i": i } as React.CSSProperties} transform={`translate(${p.x} ${p.y})`}>
            <circle className="find__ring" r={3 + p.r * 1.4} />
            <circle r={1.4 + p.r * 0.45} />
          </g>
        ))}
      </svg>
      <ul className="find__list">
        {PINS.slice(0, 4).map((p, i) => (
          <li key={p.n} style={{ "--i": i } as React.CSSProperties}><span>{p.n}</span><span className="fig">{p.r} role{p.r > 1 ? "s" : ""}</span></li>
        ))}
      </ul>
    </div>
  );
}

// Rows arrive in ad order, then sort themselves by score.
const ROWS = [
  { n: "Copper Kettle Bar", s: 48 },
  { n: "Riverside Grand Hotel", s: 89 },
  { n: "Shoreditch Nights Group", s: 61 },
  { n: "Olive & Ember Kitchen", s: 74 },
  { n: "Kensington Park Suites", s: 69 },
];
const RANK = [...ROWS].sort((a, b) => b.s - a.s).map((r) => r.n);
function ScoreScene({ on }: { on: boolean }) {
  return (
    <ol className={`score-scene${on ? " is-on" : ""}`}>
      {ROWS.map((r, i) => (
        <li key={r.n} className={RANK[0] === r.n ? "is-top" : undefined} style={{ "--from": i, "--to": RANK.indexOf(r.n), "--w": `${r.s}%` } as React.CSSProperties}>
          <span className="score-scene__n">{r.n}</span>
          <span className="score-scene__bar"><i /></span>
          <span className="fig">{r.s}</span>
        </li>
      ))}
    </ol>
  );
}

const PITCH = "Hi, saw Riverside Grand is hiring a Sous Chef and Commis Chef. We place vetted kitchen staff across Southwark, often within 48 hours. Worth sending you two CVs this week?";
function PitchScene({ on, reduced }: { on: boolean; reduced: boolean }) {
  const [n, setN] = useState(reduced ? PITCH.length : 0);
  useEffect(() => {
    if (reduced) return setN(PITCH.length);
    if (!on) return setN(0);
    let i = 0;
    const id = setInterval(() => {
      i += 2;
      setN(Math.min(i, PITCH.length));
      if (i >= PITCH.length) clearInterval(id);
    }, 28);
    return () => clearInterval(id);
  }, [on, reduced]);
  return (
    <div className="pitch-scene">
      <div className="pitch-scene__to"><span>To</span> Riverside Grand Hotel · General Manager</div>
      <p className="pitch-scene__body">{PITCH.slice(0, n)}<span className="caret" /></p>
      <div className="pitch-scene__by"><span>Qwen3 30B</span><span className="fig">2.8s</span><span className="fig">30 words</span></div>
    </div>
  );
}

const LANES = ["Contacted", "Meeting", "Won"];
const CARDS = [
  { n: "Riverside Grand", s: 2 },
  { n: "Olive & Ember", s: 1 },
  { n: "Mayfair Events", s: 0 },
  { n: "Kensington Park", s: 0 },
];
function TrackScene({ on }: { on: boolean }) {
  return (
    <div className={`track${on ? " is-on" : ""}`}>
      {LANES.map((l, li) => (
        <div key={l} className={`track__lane${li === 2 ? " track__lane--won" : ""}`}>
          <span className="track__h">{l}</span>
          {CARDS.filter((c) => c.s === li).map((c, ci) => (
            <span key={c.n} className="track__card" style={{ "--i": li * 2 + ci } as React.CSSProperties}>{c.n}</span>
          ))}
        </div>
      ))}
    </div>
  );
}
