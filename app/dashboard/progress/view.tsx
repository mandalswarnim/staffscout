"use client";
import Pipeline from "../pipeline.tsx";
import { useDash } from "../use-dash.ts";
import { moveTo } from "../act.tsx";
import type { VenueRow } from "../types.ts";

export default function ProgressView() {
  const { data, failed, reload, setData } = useDash();
  async function onStage(id: string, status: VenueRow["status"]) {
    setData((d) => d && { ...d, pipeline: d.pipeline.map((l) => (l.id === id ? { ...l, status } : l)) });
    await moveTo(id, status);
  }
  return (
    <div className="wrap">
      <div className="pagehead"><div><h1>Progress</h1><p>Every venue you&rsquo;re working on, from first message to won.</p></div></div>
      <Pipeline data={data} failed={failed} onRetry={reload} onStage={onStage} />
    </div>
  );
}
