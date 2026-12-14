import type { Stat } from "@/lib/stats.ts";

// One plain sentence of real numbers, once they are worth saying. Until then, nothing.
export default function Counters({ stats }: { stats: Stat[] }) {
  if (stats.length === 0) return null;
  const parts = stats.map((s) => (
    <span key={s.key}>
      <b className="fig">{s.value.toLocaleString("en-GB")}</b> {s.label}
    </span>
  ));
  return (
    <p className="tally">
      So far:{" "}
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && (i === parts.length - 1 ? " and " : ", ")}
          {p}
        </span>
      ))}
      .
    </p>
  );
}
