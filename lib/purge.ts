import { db } from "./db.ts";
import { notAClient } from "./score.ts";
import type { Venue } from "./types.ts";

// One-off clean-up of rival staffing, recruitment and guarding firms already in the venue store
// (`npm run rivals`, add `-- --apply` to remove them). Event staffing firms are kept: they are
// subcontract clients while they hire. Each removed name is never collected again.

/** Why a stored venue is a rival, or undefined when it may be a client. */
export function rivalReason(v: Venue): string | undefined {
  if (v.subcontract) return undefined;
  if (v.rival) return "its website or SIC codes say it is an agency";
  if (v.business === "agency") return `SIC ${v.sic?.join(", ")}`;
  if (notAClient(v.name)) return "its name is a recruiter, agency or guarding firm";
  return undefined;
}

export async function purgeRivals(apply = false): Promise<{ name: string; why: string }[]> {
  const found: { v: Venue; why: string }[] = [];
  for (let after = ""; ; ) {
    const page = await db().venuePage(after, 500);
    if (!page.length) break;
    after = page[page.length - 1].id;
    for (const v of page) {
      const why = rivalReason(v);
      if (why) found.push({ v, why });
    }
  }
  if (apply && found.length) {
    await Promise.all(found.map(({ v }) => db().optOut("rival", v.nameKey)));
    await db().deleteVenues(found.map(({ v }) => v.id));
  }
  return found.map(({ v, why }) => ({ name: v.name, why }));
}
