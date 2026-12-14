"use client";
import { useEffect, useRef, useState } from "react";
import { useInView, usePrefersReducedMotion, useTween } from "./hooks.ts";

// The hero: a scripted iMessage thread on the left, the agency dashboard reacting on the right.
// Sample venues only (the same fictional ones the public demo uses); it never shows real turns.

type Msg = { id: number; who: "me" | "bot" | "day"; text: string };
type Dash = { venues: number; roles: number; rows: number; focus: boolean; stage: number; draft: boolean };

const VENUES = [
  { name: "Riverside Grand Hotel", area: "Southwark", sector: "Hotel", roles: "Sous Chef, Commis Chef, Room Attendant", score: 89, fresh: "1d" },
  { name: "Olive & Ember Kitchen", area: "Soho", sector: "Restaurant", roles: "Chef de Partie, FOH Waiter", score: 74, fresh: "2d" },
  { name: "Kensington Park Suites", area: "Kensington", sector: "Hotel", roles: "Housekeeper, Supervisor", score: 69, fresh: "1d" },
  { name: "Mayfair Events Collective", area: "Mayfair", sector: "Events", roles: "Banqueting Waiter, Event Staff", score: 66, fresh: "today" },
];
const STAGES = ["Drafted", "Contacted", "Meeting", "Won"];

const REPLY_SEARCH =
  "7 venues hiring chefs in London. Top picks:\n\n1. Riverside Grand Hotel (Southwark), score 89\n   3 open roles, posted in the last 48h\n2. Olive & Ember Kitchen (Soho), score 74\n3. Kensington Park Suites, score 69";
const REPLY_PITCH =
  "Draft for Riverside Grand Hotel:\n\n“Hi, saw Riverside Grand is hiring a Sous Chef and Commis Chef. We place vetted kitchen staff across Southwark, often within 48 hours. Worth sending you two CVs this week?”\n\nReply “email 1”, “call 1” or “edit 1 shorter”.";
const REPLY_EMAIL = "Sent. Logged Riverside Grand Hotel as contacted.";
const REPLY_MEETING = "Riverside Grand Hotel marked as meeting.";
const REPLY_WON = "Riverside Grand Hotel marked as won. Nice one.";

const EMPTY: Dash = { venues: 0, roles: 0, rows: 0, focus: false, stage: -1, draft: false };
const FINAL: Dash = { venues: 7, roles: 12, rows: 4, focus: true, stage: 3, draft: true };
const FINAL_MSGS: Msg[] = [
  { id: 1, who: "me", text: "hotels hiring chefs" },
  { id: 2, who: "bot", text: REPLY_SEARCH },
  { id: 3, who: "me", text: "pitch 1" },
  { id: 4, who: "bot", text: REPLY_PITCH },
  { id: 5, who: "me", text: "email 1" },
  { id: 6, who: "bot", text: REPLY_EMAIL },
  { id: 7, who: "day", text: "Thursday 10:14" },
  { id: 8, who: "me", text: "won 1" },
  { id: 9, who: "bot", text: REPLY_WON },
];

class Stop extends Error {}

export default function HeroDemo() {
  const reduced = usePrefersReducedMotion();
  const [stageRef, inView] = useInView<HTMLDivElement>(0.25);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [dash, setDash] = useState<Dash>(EMPTY);
  const [won, setWon] = useState(false);
  const tilt = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduced) {
      setMsgs(FINAL_MSGS);
      setDash(FINAL);
      setWon(true);
      setTyping(false);
      setDraft("");
      return;
    }
    if (!inView) return;
    let stopped = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) =>
      new Promise<void>((res, rej) => {
        timers.push(setTimeout(() => (stopped ? rej(new Stop()) : res()), ms));
      });
    let id = 0;
    const push = (who: Msg["who"], text: string) => setMsgs((m) => [...m, { id: ++id, who, text }].slice(-7));
    const type = async (text: string) => {
      await wait(500);
      for (let i = 1; i <= text.length; i++) {
        setDraft(text.slice(0, i));
        await wait(55 + Math.random() * 55);
      }
      await wait(320);
      setDraft("");
      push("me", text);
    };
    const reply = async (text: string, think = 1100) => {
      await wait(350);
      setTyping(true);
      await wait(think);
      setTyping(false);
      push("bot", text);
    };

    (async () => {
      while (!stopped) {
        setMsgs([]);
        setDash(EMPTY);
        setWon(false);
        await wait(700);

        await type("hotels hiring chefs");
        await reply(REPLY_SEARCH, 1500);
        setDash((d) => ({ ...d, venues: 7, roles: 12 }));
        for (let r = 1; r <= VENUES.length; r++) {
          await wait(260);
          setDash((d) => ({ ...d, rows: r }));
        }
        await wait(1400);

        await type("pitch 1");
        setDash((d) => ({ ...d, focus: true }));
        await reply(REPLY_PITCH, 1900);
        setDash((d) => ({ ...d, stage: 0, draft: true }));
        await wait(2600);

        await type("email 1");
        await reply(REPLY_EMAIL, 900);
        setDash((d) => ({ ...d, stage: 1 }));
        await wait(1300);

        push("day", "Thursday 10:14");
        setDash((d) => ({ ...d, stage: 2 }));
        await wait(1100);

        await type("won 1");
        await reply(REPLY_WON, 800);
        setDash((d) => ({ ...d, stage: 3 }));
        setWon(true);
        await wait(5200);
      }
    })().catch((e) => {
      if (!(e instanceof Stop)) throw e;
    });
    return () => {
      stopped = true;
      timers.forEach(clearTimeout);
    };
  }, [inView, reduced]);

  // A few degrees of tilt toward the pointer, so the stage feels like an object.
  function onMove(e: React.PointerEvent) {
    if (reduced || e.pointerType !== "mouse" || !tilt.current) return;
    const r = tilt.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    tilt.current.style.setProperty("--rx", `${(-y * 5).toFixed(2)}deg`);
    tilt.current.style.setProperty("--ry", `${(x * 7).toFixed(2)}deg`);
  }
  function onLeave() {
    tilt.current?.style.setProperty("--rx", "0deg");
    tilt.current?.style.setProperty("--ry", "0deg");
  }

  return (
    <div className="hd" ref={stageRef} onPointerMove={onMove} onPointerLeave={onLeave} aria-label="Demo: an agency owner texting StaffScout, with the dashboard updating" role="img">
      <div className="hd__tilt" ref={tilt}>
        <Board dash={dash} won={won} reduced={reduced} />
        <Phone msgs={msgs} draft={draft} typing={typing} />
      </div>
      <p className="hd__note">Demo with sample venues</p>
    </div>
  );
}

function Phone({ msgs, draft, typing }: { msgs: Msg[]; draft: string; typing: boolean }) {
  return (
    <div className="phone" aria-hidden="true">
      <div className="phone__screen">
        <div className="phone__island" />
        <div className="phone__head">
          <span className="phone__avatar"><img src="/brand/mark.svg" alt="" /></span>
          <span className="phone__name">StaffScout</span>
          <span className="phone__meta">iMessage</span>
        </div>
        <div className="phone__thread">
          {msgs.map((m) =>
            m.who === "day" ? (
              <p key={m.id} className="phone__day">{m.text}</p>
            ) : (
              <p key={m.id} className={`im im--${m.who}`}>{m.text}</p>
            ),
          )}
          {typing && (
            <p className="im im--bot im--typing"><i /><i /><i /></p>
          )}
        </div>
        <div className="phone__composer">
          <span className={draft ? "phone__input is-typing" : "phone__input"}>{draft || "iMessage"}</span>
          <span className={draft ? "phone__send is-on" : "phone__send"}>↑</span>
        </div>
      </div>
    </div>
  );
}

function Board({ dash, won, reduced }: { dash: Dash; won: boolean; reduced: boolean }) {
  const venues = useTween(dash.venues, 900, reduced);
  const roles = useTween(dash.roles, 1100, reduced);
  const pipe = useTween(dash.stage >= 0 ? 1 : 0, 400, reduced);
  const wonN = useTween(won ? 1 : 0, 400, reduced);
  return (
    <div className="board-card" aria-hidden="true">
      <div className="board-card__top">
        <span className="board-card__title">Today · London</span>
        <span className="live"><i />Live</span>
      </div>
      <dl className="kpis">
        <div><dt>Venues</dt><dd>{venues}</dd></div>
        <div><dt>Roles</dt><dd>{roles}</dd></div>
        <div><dt>Pipeline</dt><dd>{pipe}</dd></div>
        <div className={won ? "is-won" : undefined}><dt>Won</dt><dd>{wonN}</dd></div>
      </dl>
      <div className="vstack">
      <ol className={`vghost${dash.rows > 0 ? " is-gone" : ""}`} aria-hidden="true">
        {VENUES.map((v) => (
          <li key={v.name}><i /><i /></li>
        ))}
      </ol>
      <ol className="vrows">
        {VENUES.map((v, i) => (
          <li key={v.name} className={`vrow${i < dash.rows ? " is-in" : ""}${dash.focus && i === 0 ? " is-focus" : ""}`} style={{ "--i": i } as React.CSSProperties}>
            <span className="vrow__rank">{i + 1}</span>
            <span className="vrow__name">{v.name}<small>{v.area} · {v.sector} · {v.fresh}</small></span>
            <span className="vrow__bar"><i style={{ "--w": `${v.score}%` } as React.CSSProperties} /></span>
            <span className="vrow__score">{v.score}</span>
          </li>
        ))}
      </ol>
      </div>
      <div className="lane">
        <div className="lane__cols">
          {STAGES.map((s, i) => (
            <span key={s} className={dash.stage >= i ? "is-past" : undefined}>
              {won && i === STAGES.length - 1 ? <em className="lane__badge">+ new client</em> : s}
            </span>
          ))}
        </div>
        <div className="lane__track">
          <span className="lane__cell" /><span className="lane__cell" /><span className="lane__cell" /><span className="lane__cell" />
          <span className={`lane__chip${dash.stage >= 0 ? " is-in" : ""}${won ? " is-won" : ""}`} style={{ "--s": Math.max(dash.stage, 0) } as React.CSSProperties}>
            Riverside
          </span>
        </div>
      </div>
      <div className={`draftline${dash.draft ? " is-in" : ""}`}>
        <span>Draft · Qwen3 30B · 2.8s</span>
        <span>30 words</span>
      </div>
    </div>
  );
}
