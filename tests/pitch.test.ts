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
  assert.match(opened, /New Place is waiting for its first food hygiene inspection/);
  assert.doesNotMatch(opened, /just opened/, "the register doesn't say so");
  assert.doesNotMatch(opened, /hiring for|vetted|undefined/);
  assert.match(templatePitch({ ...base, signals: [{ kind: "event", source: "skiddle", ref: "2", title: "Gig", at: "2026-12-01" }] }, p), /events coming up/);
  assert.doesNotMatch(callScript(base, p), /undefined|hiring a/);
  assert.match(templatePitch({ ...base, roles: ["Head Chef"] }, p), /is hiring for head chef/);
});

test("pitch edits redact both instructions and draft before contacting the model", async (t) => {
  const { draftPitch } = await import("../lib/pitch.ts");
  process.env.LLM_API_KEY = "stub";
  process.env.LLM_BASE_URL = "https://example.test";
  let body = "";
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    body = String(init.body);
    return Response.json({ choices: [] });
  });
  const lead = { id: "v", company: "Venue", location: "London", roles: [], adCount: 0, newestAd: "", sector: "hotel" as const, score: 40, why: "", status: "new" as const, draft: "Call 07700 900123 or old@example.test" };
  await draftPitch(lead, { name: "Agency", senderName: "Alex", pitch: "", proof: "" }, "Add 07700 900456 or new@example.test");
  assert.doesNotMatch(body, /07700|example.test/);
  assert.equal(body.match(/\[phone\]/g)?.length, 2);
  assert.equal(body.match(/\[email\]/g)?.length, 2);
});
