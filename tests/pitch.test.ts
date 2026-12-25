import { test } from "node:test";
import type { Lead } from "../lib/types.ts";
import { templatePitch } from "../lib/pitch.ts";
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
  assert.match(opened, /New Place on the food hygiene register, waiting for its first inspection/);
  assert.doesNotMatch(opened, /just opened/, "the register doesn't say so");
  assert.doesNotMatch(opened, /hiring for|vetted|undefined/);
  assert.match(templatePitch({ ...base, signals: [{ kind: "event", source: "skiddle", ref: "2", title: "Gig", at: new Date(Date.now() + 9 * 864e5).toISOString() }] }, p), /I saw that Gig is coming up at New Place on \w+day/);
  assert.doesNotMatch(callScript(base, p), /undefined|hiring a/);
  assert.match(templatePitch({ ...base, roles: ["Head Chef"] }, p), /I saw your advert for a head chef at New Place\./);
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

test("first messages say only what the signals and the agency's profile support", async () => {
  const at = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
  const lead = (over: object) => ({ id: "x", company: "Fennel Yard", location: "", roles: [], adCount: 0, newestAd: "", sector: "restaurant", score: 1, why: "", status: "new", ...over }) as Lead;
  const ad = (title: string, days: number, ref = title) => ({ kind: "hiring" as const, source: "adzuna" as const, ref, title, at: at(days) });
  const chefs = { name: "Pass & Prep", senderName: "Morgan", pitch: "Chefs and kitchen porters", proof: "" };
  const guards = { ...chefs, pitch: "SIA licensed door supervisors and event security" };

  assert.doesNotMatch(templatePitch(lead({ signals: [ad("Sous Chef", 2), ad("Kitchen Porter", 5)] }), chefs), /advert for[^.]*porter/, "one date, so only that day's jobs");
  assert.match(templatePitch(lead({ signals: [ad("Line Cook", 40)] }), chefs), /If you're still looking[^]*Is the job still open\?/, "an old advert is asked about, not assumed");
  assert.match(templatePitch(lead({ signals: [ad("Waiter / Waitress", 1)] }), chefs), /advert for a waiter at/);
  assert.match(templatePitch(lead({ signals: [ad("Door Supervisor SIA", 1)] }), guards), /an SIA door supervisor/);
  const wrongTrade = templatePitch(lead({ signals: [ad("Head Chef", 1)] }), guards);
  assert.doesNotMatch(wrongTrade, /event staff|cover shifts/, "never offers what the agency doesn't supply");
  assert.doesNotMatch(templatePitch(lead({ signals: [{ kind: "new", source: "fsa", ref: "f", title: "New", at: at(95) }] }), chefs), /opening|to begin with/, "an old registration isn't news");
  assert.match(templatePitch(lead({ signals: [{ kind: "new", source: "a-new-source", ref: "f", title: "New", at: at(3) }] }), chefs), /I came across Fennel Yard while looking at venues in London[^]*Do you ever use temporary staff\?/, "an unknown kind of news is left neutral");
});

test("an AI edit can't add claims, however it types an apostrophe, and keeps the offer and the question", async (t) => {
  process.env.LLM_BASE_URL = "https://llm.test/v1";
  process.env.LLM_API_KEY = "k";
  t.after(() => {
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
  });
  let out = "";
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: out } }] }));
  const { draftPitch } = await import("../lib/pitch.ts");
  const p = { name: "Pass & Prep", senderName: "Morgan", pitch: "Chefs", proof: "" };
  const lead = { id: "x", company: "Fennel Yard", location: "", roles: ["Chef"], adCount: 1, newestAd: "", sector: "restaurant", score: 1, why: "", status: "drafted" } as unknown as Lead;
  lead.draft = templatePitch(lead, p);
  const opening = "I saw your advert for a chef at Fennel Yard.\n\nI'm Morgan from Pass & Prep. ";
  for (const claim of ["We’ve supported several venues with temporary chefs.", "Our chefs are experienced and ready to start.", "With your opening just around the corner, a backup plan helps.", "We’re already working with places nearby.", "We can send someone tomorrow for £15 an hour."]) {
    out = `${opening}${claim}\n\nWould cover help?`;
    const d = await draftPitch({ ...lead }, p, "friendlier");
    assert.equal(d.includes(claim.replace("’", "'")) || d.includes(claim), false, d);
    assert.match(d, /we supply (temporary )?chefs/i, "the offer goes back");
  }
  out = "Congratulations on growing so fast!\n\nI'm Morgan from Pass & Prep. We supply temporary chefs.\n\nWould cover help?";
  assert.match(await draftPitch({ ...lead }, p, "friendlier"), /^Hi there,\n\nI saw your advert for a chef/, "so does the reason");
  out = `${opening}We supply temporary chefs.\n\nHope that might be useful.`;
  assert.match(await draftPitch({ ...lead }, p, "friendlier"), /\?$/);
  assert.doesNotMatch(await draftPitch({ ...lead }, p, "remove the question"), /\?/);
});

test("a rewording can't guess about the venue or compare it with others", () => {
  for (const guess of [
    "It's common for places like yours to need extra hands at peak times.",
    "This could ease the transition while you build your team.",
    "Would you need support on the night?",
    "Hope things are going well with the work.",
    "We can help keep things running smoothly.",
    "We could step in while you find someone permanent.",
  ]) assert.equal(dropClaims(`We supply bar staff. ${guess}`, "Bar staff"), "We supply bar staff.", guess);
});
