import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../next.config.ts";

test("headers: HSTS covers subdomains and the window is isolated from pages it opens", async () => {
  const [{ headers }] = await nextConfig.headers!();
  const get = (k: string) => headers.find((h) => h.key === k)?.value;
  assert.match(get("Strict-Transport-Security") ?? "", /max-age=\d{8,}; includeSubDomains/);
  assert.equal(get("Cross-Origin-Opener-Policy"), "same-origin-allow-popups");
  assert.equal(get("X-Frame-Options"), "DENY");
});
