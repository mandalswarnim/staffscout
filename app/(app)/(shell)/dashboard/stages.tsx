import Link from "next/link";
import type { VenueRow } from "./types.ts";

// How you're doing: the agency's venues in four plain stages, drawn as the four compartments of a
// tray. Each compartment is a link to that stage in Progress; a hidden table gives screen readers
// the numbers.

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
  const empty = rows.every((r) => r.n === 0);
  return (
    <figure className="stages">
      <ol className="stages__list">
        {rows.map((r) => (
          <li key={r.key}>
            <Link className={`stages__row stages__row--${r.key}`} href={`/dashboard/progress?stage=${r.key}`} aria-label={`${r.label}: ${r.n} venue${r.n === 1 ? "" : "s"}. Open in Progress.`}>
              <span className="stages__label">{r.label}</span>
              <span className="stages__n">{r.n}</span>
              <span className="stages__unit">{r.n === 1 ? "venue" : "venues"}</span>
            </Link>
          </li>
        ))}
      </ol>
      {empty && <figcaption className="stages__empty">When you message a venue, you&rsquo;ll see it move from To contact to Won here.</figcaption>}
      <table className="visually-hidden">
        <caption>Your venues by stage</caption>
        <thead><tr><th scope="col">Stage</th><th scope="col">Venues</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}><th scope="row">{r.label}</th><td>{r.n}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
