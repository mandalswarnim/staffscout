import { test } from "node:test";
import assert from "node:assert/strict";
import { homeRedirect } from "../lib/home.ts";

const q = (s = "") => new URLSearchParams(s);

test("signed-in members skip the landing page; everyone else sees it", () => {
  assert.equal(homeRedirect("/", q(), { userId: "user_1", orgId: "org_1" }), "/dashboard");
  assert.equal(homeRedirect("/", q(), { userId: "user_1", orgId: null }), "/onboarding", "no agency yet");
  assert.equal(homeRedirect("/", q(), { userId: null, orgId: null }), null, "signed out: landing page");
  assert.equal(homeRedirect("/", q("home"), { userId: "user_1", orgId: "org_1" }), null, "/?home shows the landing page");
  assert.equal(homeRedirect("/privacy", q(), { userId: "user_1", orgId: "org_1" }), null, "only the home page");
});
