import type { DashData, VenueRow } from "./types.ts";
import { Empty, Failed, Loading } from "./states.tsx";

const SECTOR: Record<VenueRow["sector"], string> = { hotel: "Hotel", restaurant: "Restaurant", events: "Events", security: "Security", other: "Other" };

function age(iso: string) {
  const h = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 36e5));
  if (h < 1) return "within the hour";
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export default function Venues({ data, failed, rows, filtered, onRetry }: { data: DashData | null; failed: boolean; rows: VenueRow[]; filtered: boolean; onRetry: () => void }) {
  if (!data) return failed ? <Failed what="venues" onRetry={onRetry} /> : <Loading />;
  if (data.venues.length === 0)
    return <Empty title="No venues yet" body={<>Send <b>hotels hiring chefs</b> in the conversation and the ranked list lands here.</>} />;
  if (rows.length === 0) return <Empty title="Nothing in this sector" body="The last search found no venues here. Pick All, or search this sector by name." />;

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col" className="rank">#</th>
            <th scope="col">Venue</th>
            <th scope="col" data-col="sector">Sector</th>
            <th scope="col" data-col="roles">Open roles</th>
            <th scope="col" data-col="fresh">Newest ad</th>
            <th scope="col" className="r">Score</th>
            <th scope="col" data-col="status">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.id}>
              <td className="rank fig">{data.venues.indexOf(v) + 1}</td>
              <td>
                <div className="venue">{v.url ? <a className="textlink" href={v.url} target="_blank" rel="noreferrer" title="Open the newest job ad">{v.company}</a> : v.company}</div>
                <div className="venue-sub">{v.location}</div>
              </td>
              <td data-col="sector">{SECTOR[v.sector]}</td>
              <td data-col="roles" className="roles" title={v.roles.join(", ")}><span className="roles__list"><span className="fig">{v.adCount}</span> {v.roles.join(", ")}</span></td>
              <td data-col="fresh" className="muted">{age(v.newestAd)}</td>
              <td className="r score fig">{v.score}</td>
              <td data-col="status"><span className={`tag${v.status === "won" ? " tag--won" : v.status === "lost" ? " tag--lost" : ""}`}>{v.status}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {filtered && <p className="note">Ranks are from the full list.</p>}
    </div>
  );
}
