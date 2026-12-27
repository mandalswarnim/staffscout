import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { absorb } from "../lib/collect.ts";
import { act, keepEdits, message, remind, sent, setStage, stopEmailing } from "../lib/act.ts";
import { emailFor, subjectFor } from "../lib/pitch.ts";
import { needsProfile } from "../lib/profile.ts";
import { dashboard } from "../lib/dashboard.ts";
import { ctx } from "./helpers.ts";
import type { Found } from "../lib/sources.ts";
import type { Lead } from "../lib/types.ts";

// The message review sheet on the dashboard: open, rewrite and edit a message without typing
// a command, and the "Not interested" button.

process.env.CONTACT_LOOKUP = "off";
const now = new Date();

async function venue(name: string, ref: string) {
  const found: Found[] = [{
    name, sector: "restaurant", postcode: "W1F 8JB", lat: 51.5137, lon: -0.1362, placeFrom: "premises", address: "1 Example Road",
    contact: { mailDomain: `${ref}.co.uk`, checkedAt: new Date().toISOString(), website: `https://${ref}.co.uk`, email: `jobs@${ref}.co.uk`, phone: "020 7946 0001" },
    signal: { kind: "new", url: "https://ratings.food.gov.uk/business/1", source: "fsa", ref, title: "New premises", at: now.toISOString() },
  }];
  await absorb(found, ["W1F"], now);
  return (await db().venuesByKeys([name.toLowerCase().replace(/[^a-z]/g, "")]))[0];
}

test("the subject is the agency's edit when there is one; the sign-off and opt-out are always added", () => {
  const lead = { company: "Soho Grill", draft: "Hi there.", status: "drafted" } as Lead;
  const p = { name: "Bright Staff", senderName: "Sam", pitch: "", proof: "" };
  assert.equal(subjectFor(lead, p), "Temporary staff for Soho Grill");
  assert.equal(subjectFor({ ...lead, subject: "  " }, p), "Temporary staff for Soho Grill");
  const mail = emailFor({ ...lead, subject: "Cover for Christmas" }, p);
  assert.equal(mail.subject, "Cover for Christmas");
  assert.match(mail.text, /^Hi there\.\n\nBest regards,\nSam\nBright Staff\n\n.*reply "unsubscribe"/s);
});

test("a placeholder agency name like 'test' counts as not set", () => {
  assert.equal(needsProfile({ name: "test", senderName: "Sam" }), true);
  assert.equal(needsProfile({ name: " Demo ", senderName: "Sam" }), true);
  assert.equal(needsProfile({ name: "Bright Staff", senderName: "" }), true);
  assert.equal(needsProfile({ name: "Bright Staff", senderName: "test" }), true);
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

test("the sheet opens a draft, rewrites it, and records it as sent only when the member says so", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  const fetched: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => (fetched.push(String(url)), new Response("{}", { status: 500 })));
  t.after(() => delete process.env.RESEND_API_KEY);
  const v = await venue("Sheet Grill", "sheetgrill");
  const u = await ctx("user_sheet", "org_sheet", { name: "Bright Staff", replyTo: "owner@bright.co.uk" });

  const opened = await message(u, v.id);
  assert.equal(opened.ok, true);
  assert.equal(opened.message?.company, "Sheet Grill");
  assert.equal(opened.message?.email, "jobs@sheetgrill.co.uk");
  assert.equal(opened.message?.subject, "Temporary staff for Sheet Grill");
  assert.match(opened.message?.text ?? "", /I'm Alex from Bright Staff/);
  assert.match(opened.message?.optOut ?? "", /unsubscribe/);
  assert.match(opened.message?.warning ?? "", /limited company/, "not confirmed as a company: a reminder about consent");

  // Opening it again reuses the saved draft instead of writing a new one.
  const again = await message(u, v.id);
  assert.equal(again.message?.text, opened.message?.text);
  assert.equal(again.reply, "");

  const shorter = await act(u, v.id, "edit", "shorter");
  assert.match(shorter.command ?? "", /^edit \d+ shorter$/);

  // Copying or opening it saves the edits and nothing else.
  assert.equal(await keepEdits(u, v.id, { subject: "Christmas cover for Sheet Grill", draft: "Hi there, it's Alex. Could we help over Christmas?" }), true);
  const kept = (await db().getLead("org_sheet", v.id))!;
  assert.equal(kept.status, "drafted");
  assert.equal(kept.contactedAt, undefined);

  const r = await sent(u, v.id, {});
  assert.equal(r.ok, true);
  const lead = (await db().getLead("org_sheet", v.id))!;
  assert.equal(lead.status, "contacted");
  assert.equal(lead.sends?.length, 1);
  assert.equal(lead.sends![0].subject, "Christmas cover for Sheet Grill");
  assert.equal(lead.sends![0].to, "jobs@sheetgrill.co.uk");
  assert.match(lead.sends![0].text, /^Hi there, it's Alex\. Could we help over Christmas\?\n\nBest regards,\nAlex\nBright Staff/);
  assert.match(lead.sends![0].text, /unsubscribe/, "the opt-out line can't be edited away");
  await sent(u, v.id, {});
  assert.equal((await db().getLead("org_sheet", v.id))?.sends?.length, 1, "a double tap is one message");
  assert.equal(await db().usageSince("org_sheet", "sent", new Date(0)), 1);
  assert.equal(fetched.some((x) => x.includes("resend")), false, "nothing was emailed by StaffScout");

  // Next time it is a follow-up, not the same message again.
  const next = await message(u, v.id);
  assert.match(next.message?.subject ?? "", /^Following up/);
  assert.notEqual(next.message?.text, "Hi there, it's Alex. Could we help over Christmas?");
});

test("changing your names in Settings reaches drafts not sent yet, and keeps the member's own edits", async () => {
  const v = await venue("Names Grill", "namesgrill");
  const u = await ctx("user_names", "org_names", { name: "Test", senderName: "test" });
  assert.match((await message(u, v.id)).message!.text, /I'm test from Test\./);
  const rename = async (name: string, senderName: string) => {
    await db().updateProfile("org_names", { name, senderName });
    return { ...u, org: (await db().getOrg("org_names"))! };
  };

  // As saved before drafts kept their names.
  const old = (await db().getLead("org_names", v.id))!;
  delete old.signedAs;
  await db().saveLead("org_names", old);
  let me = await rename("Bright", "Sam");
  assert.match((await message(me, v.id)).message!.text, /I'm Sam from Bright\. We supply/);

  // Their own words stay, and a longer version of the same name isn't doubled.
  await keepEdits(me, v.id, { draft: "Hi there, Sam from Bright here. We test every chef." });
  me = await rename("Bright Staff", "Sam");
  assert.equal((await message(me, v.id)).message!.text, "Hi there, Sam from Bright Staff here. We test every chef.");
  assert.equal((await message(me, v.id)).message!.text, "Hi there, Sam from Bright Staff here. We test every chef.");

  // "Write it again" really does, with the current names.
  await keepEdits(me, v.id, { draft: "Something else entirely." });
  me = await rename("Bright $& Co", "Alex");
  assert.match((await act(me, v.id, "pitch")).message!.text, /I'm Alex from Bright \$& Co\. We supply/);

  // A sent message is a record: only the follow-up uses new names.
  await sent(me, v.id, {});
  me = await rename("Pass & Prep", "Jo");
  const next = (await message(me, v.id)).message!.text;
  assert.match(next, /It's Jo from Pass & Prep again/);
  assert.equal((await act(me, v.id, "pitch")).message!.text, next, "never a first message to a venue already written to");
  assert.match((await db().getLead("org_names", v.id))!.sends![0].text, /I'm Alex from Bright \$& Co/);
  me = await rename("Pass & Prep", "Kim");
  assert.match((await message(me, v.id)).message!.text, /It's Kim from Pass & Prep again/);
});

test("reminders: the member picks the day or none, and it shows on the dashboard when due", async () => {
  const v = await venue("Remind Bar", "remindbar");
  const u = await ctx("user_remind", "org_remind");
  assert.equal((await remind(u, v.id, 3)).ok, false, "only a venue they've contacted");
  await message(u, v.id);
  await sent(u, v.id, {});
  assert.match((await remind(u, v.id, 7)).reply, /7 days/);
  const at = (await db().getLead("org_remind", v.id))!.followUpAt!;
  assert.ok(Math.abs(Date.parse(at) - Date.now() - 7 * 864e5) < 60_000);
  assert.equal((await dashboard(u)).pipeline[0].due, undefined);
  await remind(u, v.id, 0);
  assert.equal((await db().getLead("org_remind", v.id))!.followUpAt, null);
  const lead = (await db().getLead("org_remind", v.id))!;
  lead.followUpAt = new Date(Date.now() - 1000).toISOString();
  await db().saveLead("org_remind", lead);
  assert.equal((await dashboard(u)).pipeline[0].due, 0);
});

test("'They asked us not to email' and 'The email bounced' hide the address from this agency only", async () => {
  const v = await venue("Stop Cafe", "stopcafe");
  const u = await ctx("user_stop", "org_stop");
  const other = await ctx("user_stop2", "org_stop2");
  await message(u, v.id);
  await sent(u, v.id, {});
  assert.equal((await stopEmailing(u, v.id, "asked")).ok, true);
  assert.equal((await db().getLead("org_stop", v.id))?.status, "lost");
  assert.equal((await message(u, v.id)).message?.email, undefined);
  assert.equal(JSON.stringify(await dashboard(u)).includes("jobs@stopcafe.co.uk"), false);
  assert.equal((await message(other, v.id)).message?.email, "jobs@stopcafe.co.uk");
  await sent(other, v.id, {});
  assert.match((await stopEmailing(other, v.id, "bounced")).reply, /better address/);
  assert.equal((await message(other, v.id)).message?.email, undefined);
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
