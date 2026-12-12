import { test } from "node:test";
import assert from "node:assert/strict";
import { dropClaims } from "../lib/pitch.ts";

test("unbacked assurances are removed from model drafts", () => {
  assert.equal(
    dropClaims("We can cover your chef roles. All staff are experienced and fully vetted. Shall we talk?"),
    "We can cover your chef roles. Shall we talk?",
  );
});
