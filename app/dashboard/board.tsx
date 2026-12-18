"use client";
import { useState } from "react";
import Overview from "./overview.tsx";
import Spotlight from "./spotlight.tsx";
import { useDash } from "./use-dash.ts";
import { Reply, useAct } from "./act.tsx";
import type { Pt } from "@/lib/tiles.ts";

export default function Board({ name = "" }: { name?: string }) {
  const { data } = useDash();
  const { busy, reply, setReply, onAct } = useAct();
  const [me, setMe] = useState<Pt | null>(null);
  const [locating, setLocating] = useState("");
  function locate() {
    if (!navigator.geolocation) return setLocating("Your browser can't share your location.");
    setLocating("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lon: p.coords.longitude }); setLocating(""); },
      () => setLocating("Location is off. Allow it in your browser to see distances."),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }
  return (
    <div className="wrap dash">
      <Overview data={data} name={name} onLocate={locate} located={!!me} />
      {locating && <p className="note" role="status">{locating}</p>}
      <Reply text={reply} onClose={() => setReply("")} />
      {data && <Spotlight leads={data.today} busy={busy} onAct={onAct} />}
      <p><a className="link" href="/dashboard/venues">See all venues</a></p>
    </div>
  );
}
