import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { hashUser } from "../lib/privacy.ts";
import { LINK_TRIES, linkTryAllowed } from "../lib/ratelimit.ts";

test("link codes: a sender gets a few tries per 15 minutes, then is ignored", async () => {
  const store = db();
  const guesser = hashUser("+447700900123");
  const other = hashUser("+447700900124");
  const t = Date.UTC(2026, 11, 19, 10, 0);
  for (let i = 0; i < LINK_TRIES; i++) assert.equal(await linkTryAllowed(guesser, store, t + i * 1000), true);
  assert.equal(await linkTryAllowed(guesser, store, t + 60_000), false, "over the limit");
  assert.equal(await linkTryAllowed(other, store, t + 60_000), true, "counted per sender");
  assert.equal(await linkTryAllowed(guesser, store, t + 15 * 60_000), true, "a new window");
});
