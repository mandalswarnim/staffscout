"use client";
import type { DashData, VenueRow } from "./types.ts";
import { Failed, Loading } from "./states.tsx";

export const STAGES: [VenueRow["status"], string][] = [
  ["new", "New"], ["drafted", "Drafted"], ["contacted", "Contacted"], ["replied", "Replied"], ["meeting", "Meeting"], ["won", "Won"], ["lost", "Lost"],
];

// Columns side by side on a computer; on a phone they scroll sideways, one stage at a time.
export default function Pipeline({ data, failed, onRetry, onStage }: { data: DashData | null; failed: boolean; onRetry: () => void; onStage: (id: string, s: VenueRow["status"]) => void }) {
  if (!data) return failed ? <Failed what="the pipeline" onRetry={onRetry} /> : <Loading rows={2} />;
  return (
    <section aria-labelledby="pipe-h">
      <h2 id="pipe-h" className="visually-hidden">Pipeline</h2>
      <div className="pipe">
        {STAGES.map(([s, label]) => {
          const items = data.pipeline.filter((l) => l.status === s);
          return (
            <div key={s} className={`pipe__col pipe__col--${s}`}>
              <div className="pipe__top"><h3>{label}</h3><span className="fig pipe__n">{items.length}</span></div>
              {items.length > 0 ? (
                <ul>
                  {items.map((l) => (
                    <li key={l.id} className="pipe__card">
                      <a className="textlink" href={`/dashboard/lead/${encodeURIComponent(l.id)}`}>{l.company}</a>
                      <label className="visually-hidden" htmlFor={`stage-${l.id}`}>Stage for {l.company}</label>
                      <select id={`stage-${l.id}`} className="pipe__stage" value={l.status} onChange={(e) => onStage(l.id, e.target.value as VenueRow["status"])}>
                        {STAGES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="pipe__none">None</p>
              )}
            </div>
          );
        })}
      </div>
      {data.pipeline.length === 0 && (
        <p className="note">Venues join the pipeline when you press <b>Pitch</b> or send <b>pitch 1</b>. Move them along here or text <b>won 1</b>.</p>
      )}
    </section>
  );
}
