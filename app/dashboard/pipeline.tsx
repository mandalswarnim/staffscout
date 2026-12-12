import type { DashData, VenueRow } from "./types.ts";
import { Failed, Loading } from "./states.tsx";

const STAGES: [VenueRow["status"], string][] = [
  ["new", "New"], ["drafted", "Drafted"], ["contacted", "Contacted"], ["replied", "Replied"], ["meeting", "Meeting"], ["won", "Won"], ["lost", "Lost"],
];

export default function Pipeline({ data, failed, onRetry }: { data: DashData | null; failed: boolean; onRetry: () => void }) {
  if (!data) return failed ? <Failed what="the pipeline" onRetry={onRetry} /> : <Loading rows={2} />;
  return (
    <>
      <div className="pipe">
        {STAGES.map(([s, label]) => {
          const items = data.pipeline.filter((l) => l.status === s);
          return (
            <div key={s} className={`pipe__col pipe__col--${s}`}>
              <div className="pipe__top"><h3>{label}</h3><span className="fig pipe__n">{items.length}</span></div>
              {items.length > 0 ? (
                <ul>{items.map((l) => <li key={l.id} className="stock pipe__card">{l.company}</li>)}</ul>
              ) : (
                <p className="pipe__none">None</p>
              )}
            </div>
          );
        })}
      </div>
      {data.pipeline.length === 0 && (
        <p className="note">
          Venues join the pipeline when you send <b>pitch 1</b>. Move them on with <b>sent</b>, <b>meeting 1</b> or <b>won 1</b>.
        </p>
      )}
    </>
  );
}
