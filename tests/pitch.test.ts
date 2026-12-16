import { test } from "node:test";
import assert from "node:assert/strict";
import { dropClaims } from "../lib/pitch.ts";

test("unbacked assurances are removed from model drafts", () => {
  assert.equal(
    dropClaims("We can cover your chef roles. All staff are experienced and fully vetted. Shall we talk?"),
    "We can cover your chef roles. Shall we talk?",
  );
});

test("venues without job ads get a pitch and call script about why now, never 'hiring for' nothing", async () => {
  const { templatePitch, callScript } = await import("../lib/pitch.ts");
  const p = { name: "Test Agency", senderName: "Sam", pitch: "", proof: "" };
  const base = { id: "v", company: "New Place", location: "Soho", roles: [] as string[], adCount: 0, newestAd: "", sector: "hotel" as const, score: 40, why: "", status: "new" as const };
  const opened = templatePitch({ ...base, signals: [{ kind: "new", source: "fsa", ref: "1", title: "New", at: "2026-12-01" }] }, p);
  assert.match(opened, /New Place has just opened/);
  assert.doesNotMatch(opened, /hiring for|vetted|undefined/);
  assert.match(templatePitch({ ...base, signals: [{ kind: "event", source: "skiddle", ref: "2", title: "Gig", at: "2026-12-01" }] }, p), /events coming up/);
  assert.doesNotMatch(callScript(base, p), /undefined|hiring a/);
  assert.match(templatePitch({ ...base, roles: ["Head Chef"] }, p), /is hiring for head chef/);
});
