"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Mirror from "../mirror.tsx";
import Leads from "./leads.tsx";
import Pipeline from "./pipeline.tsx";
import DraftCard from "./draft.tsx";
import LeadCard from "./lead-card.tsx";
import Imessage from "./imessage.tsx";
import { LeadMap } from "./map.tsx";
import { km } from "@/lib/geo.ts";
import type { Pt } from "@/lib/tiles.ts";
import type { DashData, VenueRow, Verb } from "./types.ts";

const TABS = [
  ["leads", "Leads"],
  ["map", "Map"],
  ["pipeline", "Pipeline"],
  ["chat", "Chat"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Wide screens show the conversation beside the board; phones get it as a tab. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 68rem)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

export default function Board() {
  const wide = useWide();
  const [data, setData] = useState<DashData | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<{ id: string; verb: Verb } | null>(null);
  const [reply, setReply] = useState<{ text: string; command: string } | null>(null);
  const [me, setMe] = useState<Pt | null>(null);
  const [locating, setLocating] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const asked = (TABS.find(([t]) => t === params.get("tab"))?.[0] ?? "leads") as Tab;
  const tab: Tab = wide && asked === "chat" ? "leads" : asked;
  const sector = params.get("sector") ?? "all";
  const list = params.get("list") === "search" ? "search" : "today";

  const load = useCallback(
    () =>
      fetch("/api/dashboard")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j: DashData) => { setData(j); setFailed(false); })
        .catch(() => setFailed(true)),
    [],
  );
  useEffect(() => {
    load();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
  }, [load]);

  const setParam = (k: string, v: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (v === fallback) next.delete(k);
    else next.set(k, v);
    router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
  };

  const source = list === "search" ? data?.venues ?? [] : data?.today ?? [];
  const rows = sector === "all" ? source : source.filter((v) => v.sector === sector);
  const distance = (l: VenueRow) => (me && l.lat != null && l.lon != null ? km(me, { lat: l.lat, lon: l.lon }) : undefined);
  const markers = useMemo(
    () => rows.filter((l) => l.lat != null && l.lon != null).map((l) => ({ id: l.id, lat: l.lat!, lon: l.lon!, label: l.company, score: l.score, selected: l.id === picked })),
    [rows, picked],
  );
  const pickedLead = rows.find((l) => l.id === picked);

  async function onAct(id: string, verb: Verb) {
    setBusy({ id, verb });
    try {
      const r = await fetch("/api/app/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, verb }) });
      const j = await r.json().catch(() => ({}));
      setReply({ text: j.reply ?? "That did not go through. Try again in a moment.", command: j.ok ? j.command ?? "" : "" });
    } catch {
      setReply({ text: "That did not go through. Try again in a moment.", command: "" });
    }
    setBusy(null);
    load();
  }
  async function onStage(id: string, status: VenueRow["status"]) {
    setData((d) => d && { ...d, pipeline: d.pipeline.map((l) => (l.id === id ? { ...l, status } : l)) });
    await fetch("/api/app/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) }).catch(() => {});
    load();
  }
  function locate() {
    if (!navigator.geolocation) return setLocating("Your browser can't share your location.");
    setLocating("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lon: p.coords.longitude }); setLocating(""); },
      () => setLocating("Location is off. Allow it in your browser to see distances."),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }

  const pipeline = data?.pipeline ?? [];
  const withContact = (data?.today ?? []).filter((l) => l.contact?.email || l.contact?.phone || l.people?.length).length;

  return (
    <div className="dash">
      <div className="head">
        <div>
          <h1>Today</h1>
          <p>London venues that need staff now, best first.</p>
        </div>
        <button type="button" className="btn btn--card" onClick={locate}>{me ? "Update my location" : "Near me"}</button>
      </div>
      {locating && <p className="note" role="status">{locating}</p>}

      <dl className="stats">
        <div><dt>Best today</dt><dd className="fig">{data ? data.today.length : "–"}</dd></div>
        <div><dt>With a contact</dt><dd className="fig">{data ? withContact : "–"}</dd></div>
        <div><dt>In pipeline</dt><dd className="fig">{data ? pipeline.length : "–"}</dd></div>
        <div><dt>Won</dt><dd className="fig">{data ? pipeline.filter((l) => l.status === "won").length : "–"}</dd></div>
      </dl>

      <nav className="tabs" aria-label="Dashboard">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" className={`tabs__tab tabs__tab--${t}`} aria-current={tab === t ? "page" : undefined} onClick={() => setParam("tab", t, "leads")}>
            {label}
          </button>
        ))}
      </nav>

      {reply && (
        <div className="reply" role="status">
          <div>
            <p>{reply.text}</p>
            {reply.command && (
              <p className="reply__hint">
                {data?.imessage.linked
                  ? <>Next time, just text <b>{reply.command}</b> to StaffScout.</>
                  : <>You can do this by text too. <button type="button" className="textlink imsg__link" onClick={() => { setReply(null); setParam("tab", "leads", "leads"); window.scrollTo({ top: 0 }); }}>Connect iMessage</button></>}
              </p>
            )}
          </div>
          <button type="button" className="btn btn--card" onClick={() => setReply(null)}>Close</button>
        </div>
      )}

      {(tab === "leads" || tab === "chat") && <Imessage data={data} />}

      <div className="board">
        <div className="board__main">
          {tab === "leads" && (
            <Leads
              data={data} failed={failed} rows={rows} list={list} sector={sector} distance={distance} busy={busy} onRetry={load}
              setList={(l) => setParam("list", l, "today")} setSector={(s) => setParam("sector", s, "all")} onAct={onAct}
            />
          )}
          {tab === "map" && (
            <section aria-label="Map">
              <LeadMap markers={markers} me={me} onPick={setPicked} />
              {pickedLead ? (
                <LeadCard lead={pickedLead} distance={distance(pickedLead)} busy={busy?.id === pickedLead.id ? busy.verb : null} onAct={(v) => onAct(pickedLead.id, v)} />
              ) : (
                <p className="note">{markers.length ? "Tap a pin to see the venue." : "No venues with a known place in this list yet."}</p>
              )}
            </section>
          )}
          {tab === "pipeline" && <Pipeline data={data} failed={failed} onRetry={load} onStage={onStage} />}
          {tab === "chat" && (
            <section aria-label="Chat" className="chat-tab">
              <Mirror onSent={load} turnsUrl="/api/app/turns" brainUrl="/api/app/brain" />
              <h2 className="chat-tab__h">Latest draft</h2>
              <DraftCard data={data} failed={failed} />
            </section>
          )}
        </div>

        {wide && <aside className="board__aside">
          <section aria-labelledby="conv-h">
            <div className="section-head"><h2 id="conv-h">Conversation</h2></div>
            <Mirror onSent={load} turnsUrl="/api/app/turns" brainUrl="/api/app/brain" />
          </section>
          <section aria-labelledby="draft-h">
            <div className="section-head"><h2 id="draft-h">Latest draft</h2></div>
            <DraftCard data={data} failed={failed} />
          </section>
        </aside>}
      </div>
    </div>
  );
}
