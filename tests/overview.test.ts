import { test } from "node:test";
import assert from "node:assert/strict";
import { foundSince, londonDay, progressOf, signalOf, trendOf } from "../lib/overview.ts";
import type { Lead, Venue } from "../lib/types.ts";

const NOW = Date.parse("2026-12-16T10:00:00Z");
const DAY = 864e5;
const venue = (id: string, firstSeen: number, signals: Venue["signals"]): Venue =>
  ({ id, name: id, key: id, sector: "restaurant", outcode: "W1F", signals, firstSeen: new Date(firstSeen).toISOString(), lastSeen: new Date(NOW).toISOString() }) as unknown as Venue;
const sig = (kind: "hiring" | "new" | "event", at: number) => ({ kind, source: "fsa" as const, ref: `${kind}${at}`, title: "", at: new Date(at).toISOString() });

test("each venue counts once, on the day of its newest job ad, or the day it was found", () => {
  const hiring = venue("a", NOW - 9 * DAY, [sig("hiring", NOW - 3 * DAY), sig("hiring", NOW - DAY), sig("new", NOW - 9 * DAY)]);
  assert.deepEqual(signalOf(hiring), { kind: "hiring", at: new Date(NOW - DAY).toISOString() });
  const opened = venue("b", NOW - 2 * DAY, [sig("new", NOW - 2 * DAY), sig("event", NOW + 5 * DAY)]);
  assert.equal(signalOf(opened)?.kind, "new");
  const events = venue("c", NOW, [sig("event", NOW + 10 * DAY)]);
  assert.deepEqual(signalOf(events), { kind: "event", at: events.firstSeen });

  const days = trendOf([hiring, opened, events, venue("old", NOW - 40 * DAY, [sig("new", NOW - 40 * DAY)])], NOW);
  assert.equal(days.length, 14);
  assert.equal(days[13].day, londonDay(NOW));
  assert.deepEqual(days[13], { day: londonDay(NOW), hiring: 0, new: 0, event: 1 });
  assert.equal(days[12].hiring, 1);
  assert.equal(days[11].new, 1);
  assert.equal(days.reduce((n, d) => n + d.hiring + d.new + d.event, 0), 3, "outside the window is left out");
  assert.equal(foundSince([hiring, opened, events], NOW), 1);
});

test("days follow London's calendar, not UTC", () => {
  assert.equal(londonDay(Date.parse("2026-07-01T23:30:00Z")), "2026-07-02"); // BST
  assert.equal(londonDay(Date.parse("2026-12-01T23:30:00Z")), "2026-12-01"); // GMT
});

test("progress counts drafts waiting, contacts this week, replies and wins", () => {
  const l = (status: Lead["status"], contactedDaysAgo?: number) =>
    ({ id: Math.random().toString(), status, contactedAt: contactedDaysAgo == null ? undefined : new Date(NOW - contactedDaysAgo * DAY).toISOString() }) as Lead;
  assert.deepEqual(progressOf([l("drafted"), l("drafted"), l("contacted", 2), l("contacted", 10), l("replied", 4), l("won", 20), l("lost")], NOW), {
    drafted: 2, contactedThisWeek: 2, replied: 2, won: 1,
  });
});
