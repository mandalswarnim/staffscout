import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { billingView } from "../../lib/billing-view.ts";
import type { Org } from "../../lib/types.ts";

// Settings → Billing on a phone: the real page body and rules, with made-up agencies.
let js: string, css: string;
test.beforeAll(async () => {
  Object.assign(process.env, { SUBSCRIPTIONS_OPEN: "true", STRIPE_PRICE_STARTER: "price_29", STRIPE_PRICE_ID: "price_49", STRIPE_PORTAL_SWITCH_CONFIGURATION: "bpc" });
  const bundle = await build({
    stdin: { contents: `
      import { createRoot } from "react-dom/client";
      import Billing from "./components/app/billing.tsx";
      import SettingsTabs from "./components/app/settings-tabs.tsx";
      createRoot(document.getElementById("root")).render(<main className="space-y-5 p-4 md:p-6 max-w-5xl"><SettingsTabs /><Billing view={window.view} /></main>);
    `, resolveDir: process.cwd(), loader: "tsx" },
    alias: { "next/navigation": "./tests/mobile/navigation.ts", "next/link": "./tests/mobile/navigation.ts" },
    bundle: true, write: false, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  });
  js = bundle.outputFiles[0].text;
  const from = resolve("app/(app)/app.css");
  css = (await postcss([tailwind()]).process(readFileSync(from, "utf8"), { from })).css;
});

const ORG = { id: "org_m", name: "Bright Staff", trialEndsAt: new Date(Date.now() + 9 * 864e5).toISOString() } as Org;
const TEAM = { ...ORG, trialEndsAt: "2026-01-01T00:00:00.000Z", subStatus: "active", priceId: "price_49", stripeCustomerId: "cus", stripeSubscriptionId: "sub", periodEnd: new Date(Date.now() + 20 * 864e5).toISOString() } as Org;
const CASES = {
  start: { org: { ...ORG, trialEndsAt: "2026-01-01T00:00:00.000Z", cardFirst: true }, isAdmin: true, used: { search: 0, draft: 0, chat: 0 }, people: 1 },
  carryOn: { org: ORG, isAdmin: true, used: { search: 42, draft: 100, chat: 3 }, people: 1 },
  team: { org: TEAM, isAdmin: true, used: { search: 1204, draft: 310, chat: 88 }, people: 3 },
  ending: { org: { ...TEAM, endsAt: TEAM.periodEnd }, isAdmin: true, used: { search: 1204, draft: 310, chat: 88 }, people: 1 },
  failed: { org: { ...TEAM, subStatus: "past_due", periodStart: new Date().toISOString() }, isAdmin: true, used: { search: 9, draft: 0, chat: 0 }, people: 1 },
  member: { org: TEAM, isAdmin: false, used: { search: 9, draft: 0, chat: 0 }, people: 3 },
};

for (const [name, input] of Object.entries(CASES)) {
  test(`billing, ${name}: fits the screen and buttons are easy to tap`, async ({ page }, info) => {
    await page.route("https://staff.test/**", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>' }));
    await page.goto("https://staff.test/");
    await page.addStyleTag({ content: css + "\n:root { --font-geist: system-ui; }" });
    await page.addScriptTag({ content: `window.view = ${JSON.stringify(billingView(input))};` + js });
    await expect(page.getByRole("heading", { name: "Your plan", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const buttons = await page.getByRole("button").all();
    if (page.viewportSize()!.width < 768) for (const b of buttons) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png`, fullPage: true });

    if (name === "member") return expect(buttons).toHaveLength(0);
    if (name === "team") {
      await expect(page.getByText("Remove 2 to choose this plan")).toBeVisible();
      await expect(page.getByRole("meter", { name: "Searches" })).toHaveAttribute("aria-valuetext", "1,204 of 3,000");
      const [post] = await Promise.all([page.waitForRequest((r) => r.method() === "POST"), page.getByRole("button", { name: "Cancel plan" }).tap()]);
      expect([new URL(post.url()).pathname, post.postData()]).toEqual(["/api/billing/portal", "step=cancel"]);
    }
    if (name === "start") {
      await expect(page.getByText("Nothing is charged today")).toBeVisible();
      await expect(page.getByRole("button", { name: "Start free trial of Starter" })).toBeVisible();
    }
    if (name === "carryOn") {
      await expect(page.getByText("add a card to carry on with your trial")).toBeVisible();
      const [post] = await Promise.all([page.waitForRequest((r) => r.method() === "POST"), page.getByRole("button", { name: "Start free trial of Team" }).tap()]);
      expect([new URL(post.url()).pathname, post.postData()]).toEqual(["/api/billing/checkout", "plan=team"]);
    }
  });
}
