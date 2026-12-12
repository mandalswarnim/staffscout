import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../lib/brain.ts";
import { fitsRole } from "../lib/jobs.ts";
import { toLeads } from "../lib/score.ts";
import { domainGuesses, extract } from "../lib/contacts.ts";

process.env.CONTACT_LOOKUP = "off";
const ad = (id: string, company: string, title = "Chef") => ({
  id, company, title, location: "London", created: new Date().toISOString(),
});

test("security search ignores office IT roles", () => {
  assert.equal(fitsRole("Door Supervisor (SIA)", "security"), true);
  assert.equal(fitsRole("Chief Information Security Officer", "security"), false);
  assert.equal(fitsRole("Asia Sales Manager", "security"), false);
});

test("competitors are dropped, chain brands merged and ranked lower", () => {
  const leads = toLeads([
    ad("1", "Kingdom Security"), ad("2", "Premier Inn"), ad("3", "Hub by Premier Inn"), ad("4", "Olive Kitchen"),
  ]);
  assert.deepEqual(leads.map((l) => l.company), ["Olive Kitchen", "Premier Inn"]);
});

test("contacts: only the venue's own domain, preferred mailbox first", () => {
  const html = '<a href="tel:+44 20 7946 0000">x</a> info@olive.co.uk hr@olive.co.uk hr@other.com';
  assert.deepEqual(extract(html, "www.olive.co.uk"), { email: "hr@olive.co.uk", phone: "+44 20 7946 0000" });
  assert.ok(domainGuesses("The Olive Group Ltd").includes("olive.co.uk"));
});

test("email: refused on the web tester, sent only to the test inbox in test mode", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  process.env.OUTREACH_TEST_EMAIL = "me@example.com";
  delete process.env.OUTREACH_TEST_MODE;
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });

  await handle("web_1", "chefs");
  assert.match(await handle("web_1", "email 1"), /only works from the agency/);
  assert.equal(sent.length, 0);

  await handle("u_1", "chefs");
  assert.match(await handle("u_1", "call 1"), /couldn't find a number/);
  assert.match(await handle("u_1", "edit 1 shorter"), /New draft/);
  assert.match(await handle("u_1", "email 1"), /Test mode/);
  assert.deepEqual(sent[0].to, ["me@example.com"]);
  assert.match(await handle("u_1", "pipeline"), /contacted/);
});
