import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { absorb } from "../lib/collect.ts";
import { act, message, send, setStage } from "../lib/act.ts";
import { emailFor, subjectFor } from "../lib/pitch.ts";
import { needsProfile } from "../lib/profile.ts";
import { dashboard } from "../lib/dashboard.ts";
import { ctx } from "./helpers.ts";
import type { Found } from "../lib/sources.ts";
import type { Lead } from "../lib/types.ts";

// The message review sheet on the dashboard: open, rewrite, edit and send a message without typing
// a command, and the "Not interested" button.

process.env.CONTACT_LOOKUP = "off";
const now = new Date();

async function venue(name: string, ref: string) {
  const found: Found[] = [{
    name, sector: "restaurant", postcode: "W1F 8JB", lat: 51.5137, lon: -0.1362, placeFrom: "premises",
    contact: { email: `jobs@${ref}.co.uk`, phone: "020 7946 0001" },
    signal: { kind: "new", source: "fsa", ref, title: "New premises", at: now.toISOString() },
  }];
  await absorb(found, ["W1F"], now);
  return (await db().venuesByKeys([name.toLowerCase().replace(/[^a-z]/g, "")]))[0];
}

test("the subject is the agency's edit when there is one; the sign-off and opt-out are always added", () => {
  const lead = { company: "Soho Grill", draft: "Hi there.", status: "drafted" } as Lead;
  const p = { name: "Bright Staff", senderName: "Sam", pitch: "", proof: "" };
  assert.equal(subjectFor(lead), "Temporary staff cover for Soho Grill");
  assert.equal(subjectFor({ ...lead, subject: "  " }), "Temporary staff cover for Soho Grill");
  const mail = emailFor({ ...lead, subject: "Cover for Christmas" }, p);
  assert.equal(mail.subject, "Cover for Christmas");
  assert.match(mail.text, /^Hi there\.\n\nBest regards,\nSam\nBright Staff\n\n.*reply "unsubscribe"/s);
});

test("a placeholder agency name like 'test' counts as not set", () => {
  assert.equal(needsProfile({ name: "test", senderName: "Sam" }), true);
  assert.equal(needsProfile({ name: " Demo ", senderName: "Sam" }), true);
  assert.equal(needsProfile({ name: "Bright Staff", senderName: "" }), true);
  assert.equal(needsProfile({ name: "Bright Staff", senderName: "Sam" }), false);
  assert.equal(needsProfile({ name: "Testa Rossa Staffing", senderName: "Sam" }), false);
});

test("the dashboard says whether messages can be signed, and never which model drafted one", async () => {
  const u = await ctx("user_prof", "org_prof", { name: "test" });
  const d = await dashboard({ ...u, isAdmin: true });
  assert.equal(d.profile.ready, false);
  assert.equal(d.profile.canEdit, true);
  await db().updateProfile("org_prof", { name: "Bright Staff" });
  const ok = await dashboard((await ctx("user_prof", "org_prof")));
  assert.equal(ok.profile.ready, true);
  assert.equal(ok.profile.canEdit, false);
  assert.equal(JSON.stringify(ok).includes("Drafted by"), false);
});

test("the sheet opens a draft, rewrites it with the agency's edits kept, and sends it as edited", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  delete process.env.OUTREACH_TEST_MODE;
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });
  const v = await venue("Sheet Grill", "sheetgrill");
  const u = await ctx("user_sheet", "org_sheet", { name: "Bright Staff", replyTo: "owner@bright.co.uk", outreachLive: false });

  const opened = await message(u, v.id);
  assert.equal(opened.ok, true);
  assert.equal(opened.message?.company, "Sheet Grill");
  assert.equal(opened.message?.email, "jobs@sheetgrill.co.uk");
  assert.equal(opened.message?.subject, "Temporary staff cover for Sheet Grill");
  assert.match(opened.message?.text ?? "", /I'm Alex from Bright Staff/);
  assert.match(opened.message?.optOut ?? "", /unsubscribe/);
  assert.equal(opened.message?.test, true);
  assert.doesNotMatch(opened.reply, /Drafted by/);

  // Opening it again reuses the saved draft instead of writing a new one.
  const again = await message(u, v.id);
  assert.equal(again.message?.text, opened.message?.text);
  assert.equal(again.reply, "");

  // "Make it shorter" runs the same edit command as a text.
  const shorter = await act(u, v.id, "edit", "shorter");
  assert.match(shorter.command ?? "", /^edit \d+ shorter$/);
  assert.ok(shorter.message?.text);

  const r = await send(u, v.id, { subject: "Christmas cover for Sheet Grill", draft: "Hi there, it's Alex. Could we help over Christmas?" });
  assert.equal(r.ok, true);
  assert.equal(r.sent, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].subject, "[TEST] Christmas cover for Sheet Grill");
  assert.match(sent[0].text, /^Hi there, it's Alex\. Could we help over Christmas\?\n\nBest regards,\nAlex\nBright Staff/);
  assert.match(sent[0].text, /reply "unsubscribe"/, "the opt-out line can't be edited away");
  assert.equal((await db().getLead("org_sheet", v.id))?.status, "contacted");
});

test("a send that doesn't go through is reported as not sent", async () => {
  delete process.env.RESEND_API_KEY;
  const v = await venue("Unsent Bar", "unsentbar");
  const u = await ctx("user_unsent", "org_unsent", { name: "Bright Staff" });
  await message(u, v.id);
  const r = await send(u, v.id, {});
  assert.equal(r.sent, false);
  assert.notEqual((await db().getLead("org_unsent", v.id))?.status, "contacted");
});

test("'Not interested' on one of today's venues puts it in Not now", async () => {
  const v = await venue("Skip Cafe", "skipcafe");
  const u = await ctx("user_skip", "org_skip");
  assert.equal(await db().getLead("org_skip", v.id), null);
  assert.equal(await setStage(u, v.id, "lost"), true);
  const l = await db().getLead("org_skip", v.id);
  assert.equal(l?.status, "lost");
  assert.equal(l?.owner, "user_skip");
  const d = await dashboard(u);
  assert.equal(d.today.find((x) => x.id === v.id)?.status, "lost");
});
