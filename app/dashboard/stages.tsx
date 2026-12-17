import Link from "next/link";
import type { VenueRow } from "./types.ts";

// How you're doing: the agency's venues in four plain stages. The only chart on the Today page.
// Each bar is a link to that stage in Progress; a hidden table gives screen readers the numbers.

const ROWS = [
  ["todo", "To contact", ["new", "drafted"]],
  ["contacted", "Contacted", ["contacted"]],
  ["talking", "Talking", ["replied", "meeting"]],
  ["won", "Won", ["won"]],
] as const;

export function stageCounts(pipeline: VenueRow[]) {
  return ROWS.map(([key, label, statuses]) => ({ key, label, n: pipeline.filter((l) => (statuses as readonly string[]).includes(l.status)).length }));
}

export default function Stages({ pipeline }: { pipeline: VenueRow[] }) {
  const rows = stageCounts(pipeline);
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (rows.every((r) => r.n === 0)) {
    return (
      <div className="status-box">
        <h3>Nothing here yet</h3>
        <p>When you message a venue, you&rsquo;ll see it move from To contact to Won here.</p>
      </div>
    );
  }
  return (
    <figure className="stages">
      <ol className="stages__list">
        {rows.map((r) => (
          <li key={r.key}>
            <Link className={`stages__row stages__row--${r.key}`} href={`/dashboard/progress?stage=${r.key}`} aria-label={`${r.label}: ${r.n} venue${r.n === 1 ? "" : "s"}. Open in Progress.`}>
              <span className="stages__label">{r.label}</span>
              <svg className="stages__bar" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
                <rect className="stages__track" width="100" height="12" />
                {r.n > 0 && <rect className="stages__fill" width={Math.max(4, (r.n / max) * 100)} height="12" />}
              </svg>
              <span className="stages__n">{r.n}</span>
            </Link>
          </li>
        ))}
      </ol>
      <table className="visually-hidden">
        <caption>Your venues by stage</caption>
        <thead><tr><th scope="col">Stage</th><th scope="col">Venues</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}><th scope="row">{r.label}</th><td>{r.n}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
