import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, summarise, type Outcome } from "../lib/report.ts";

test("the report counts what agencies get per venue, and checks the rival filter separately", () => {
  const outcomes: Outcome[] = [
    { name: "A", website: "https://a.co.uk", contact: { email: "alex@a.co.uk", phone: "020 7946 0101" }, address: "1 A St, W1D 3DH",
      people: [{ name: "Alex Morgan", role: "General Manager", source: "venue website", email: "alex@a.co.uk" }] },
    { name: "B", website: "https://b.co.uk", contact: { email: "info@b.co.uk" }, people: [{ name: "Ana Silva", role: "Director", source: "Companies House" }] },
    { name: "C", contact: {}, people: [] },
    { name: "Temps Ltd", rival: true, contact: {}, people: [], flaggedRival: true },
  ];
  const s = summarise(outcomes);
  assert.deepEqual([s.venues, s.website, s.named, s.namedEmail, s.email, s.phone, s.address, s.ready, s.rivals, s.rivalsCaught], [3, 2, 1, 1, 2, 1, 1, 1, 1, 1]);
  assert.match(compare(s, s), /\| Named GM \/ hiring person \| 1 \(33%\) \| 1 \(33%\) \|/);
  assert.match(compare(s, s), /Rival agencies caught \(of 1\)/);
});
