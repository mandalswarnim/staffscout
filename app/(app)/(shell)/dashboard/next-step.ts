import type { VenueRow } from "./types.ts";

/** The one next step for a venue at its stage: write a message, or move it along. */
export function nextStep(l: VenueRow): { label: string; to?: VenueRow["status"]; message?: boolean } | null {
  if (l.status === "new" || l.status === "drafted") return l.contact?.email ? { label: "Write message", message: true } : { label: "Mark as contacted", to: "contacted" };
  if (l.status === "contacted") return { label: "Mark as talking", to: "replied" };
  if (l.status === "replied" || l.status === "meeting") return { label: "Mark as won", to: "won" };
  return null;
}
