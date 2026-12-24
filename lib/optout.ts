import { db, type OptOut } from "./db.ts";
import { nameKey } from "./venues.ts";
import { dropPerson } from "./people.ts";
import { addressOf } from "./contacts.ts";

// A privacy objection: removes a venue, or a person's name and own address, from the shared venue store and makes
// sure the nightly jobs never collect it again. Run with `npm run optout -- venue "Cafe Joie"`.
// Agencies' own pipelines are theirs (they are the controller); ask the agency to delete it there.
export async function optOut(kind: OptOut, value: string): Promise<{ removed: number }> {
  const key = kind === "venue" ? nameKey(value) : value.trim().toLowerCase();
  if (key.length < 3) throw new Error("Give the full venue or person name.");
  await db().optOut(kind, key);
  if (kind === "venue") {
    const venues = await db().venuesByKeys([key]);
    await db().deleteVenues(venues.map((v) => v.id));
    return { removed: venues.length };
  }
  let removed = 0;
  for (let after = ""; ; ) {
    const page = await db().venuePage(after, 500);
    if (!page.length) break;
    after = page[page.length - 1].id;
    // Every venue: their address can be kept where their name isn't.
    const changed = page.filter((v) => {
      const before = JSON.stringify(v);
      dropPerson(v, key, addressOf);
      return JSON.stringify(v) !== before;
    });
    await db().saveVenues(changed);
    removed += changed.length;
  }
  return { removed };
}
