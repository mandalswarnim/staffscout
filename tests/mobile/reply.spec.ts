import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { message, newContact, read, replied, sent, unreply } from "../../lib/act.ts";
import { db } from "../../lib/db.ts";
import type { Lead } from "../../lib/types.ts";
import { ctx } from "../helpers.ts";

// From a venue to a recorded reply on a phone: open the message, "I've sent it", "They replied", one
// more tap, and an answer to send. The page is real and so is everything behind it, in memory, with the
// AI off. The venue is made up.
let js: string, css: string;
test.beforeAll(async () => {
  const bundle = await build({
    stdin: { contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import MessageSheet from "./app/(app)/(shell)/dashboard/message-sheet.tsx";
      import ReplySheet from "./app/(app)/(shell)/dashboard/reply-sheet.tsx";
      const venue = { id: "lantern", company: "The Lantern Rooms at Pennock Dock" };
      function Page() {
        const [writing, setWriting] = useState(null);
        const [replied, setReplied] = useState(null);
        return <>
          <button onClick={() => setWriting(venue)}>Write message</button>
          <button onClick={() => setReplied(venue)}>They replied</button>
          <MessageSheet target={writing} profile={{ ready: true, name: "Bright Staff", senderName: "Sam", canEdit: true }} onClose={() => setWriting(null)} />
          <ReplySheet target={replied} onClose={() => setReplied(null)} onMessage={(t) => { setReplied(null); setWriting(t); }} />
        </>;
      }
      createRoot(document.getElementById("root")).render(<Page />);
    `, resolveDir: process.cwd(), loader: "tsx" },
    alias: { "next/navigation": "./tests/mobile/navigation.ts", "next/link": "./tests/mobile/navigation.ts" },
    bundle: true, write: false, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  });
  js = bundle.outputFiles[0].text;
  const from = resolve("app/(app)/app.css");
  css = (await postcss([tailwind()]).process(readFileSync(from, "utf8"), { from })).css;
  Object.assign(process.env, { LICENSED_SOURCES: "adzuna", CONTACT_LOOKUP: "off" });
  for (const key of ["LLM_BASE_URL", "LLM_API_KEY", "DATABASE_URL"]) delete process.env[key];
});

test("venue to sent to replied to an answer, with undo", async ({ page }, info) => {
  const me = await ctx("user_mobile", `org_${info.project.name}`, { name: "Bright Staff", senderName: "Sam", pitch: "Chefs" });
  const at = new Date(Date.now() - 2 * 864e5).toISOString();
  await db().saveLead(me.org.id, {
    id: "lantern", company: "The Lantern Rooms at Pennock Dock", location: "Soho, W1F", sector: "restaurant", roles: ["Sous Chef"], adCount: 1, newestAd: at, score: 60, why: "", status: "new", limitedCompany: true,
    contact: { email: "hello@lanternrooms.example" }, signals: [{ kind: "hiring", source: "adzuna", ref: "1", title: "Sous Chef", at, url: "https://jobs.example/1" }],
  } as Lead);
  const saved = async () => (await db().getLead(me.org.id, "lantern"))!;

  await page.route("https://staff.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>' });
    const b = route.request().postDataJSON();
    const run = { message: () => message(me, b.id), sent: () => sent(me, b.id, b), replied: () => replied(me, b.id, b.outcome), read: () => read(me, b.id, b.text), unreply: () => unreply(me, b.id), contact: () => newContact(me, b.id, b.email) }[b.verb as "sent"];
    return route.fulfill({ json: run ? await run() : { ok: true } });
  });
  await page.goto("https://staff.test/");
  await page.addStyleTag({ content: css + "\n:root { --font-geist: system-ui; }" });
  await page.addScriptTag({ content: js });
  const sheet = page.getByRole("dialog");
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Write message" }).tap();
  await expect(sheet.getByRole("link", { name: /See it on Adzuna/ })).toHaveAttribute("href", "https://jobs.example/1");
  await expect(sheet.getByRole("textbox", { name: /message/i })).toHaveValue(/I saw your advert for a sous chef/);
  await fits();
  await sheet.getByRole("button", { name: "I’ve sent it" }).tap();
  await expect(sheet.getByText("Logged.")).toBeVisible();
  await page.keyboard.press("Escape");

  // Two taps.
  await page.getByRole("button", { name: "They replied" }).tap();
  await expect(sheet.getByRole("button", { name: /interested|wants rates|wrong person|not now|don’t email us/i })).toHaveCount(6);
  for (const b of await sheet.getByRole("group").getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await fits();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/reply-${info.project.name}.png` });
  await sheet.getByRole("button", { name: /Wants rates/ }).tap();
  await expect(sheet.getByRole("heading", { name: "Wants rates" })).toBeFocused();
  await expect(sheet.getByRole("textbox", { name: "An answer you could send" })).toHaveValue(/Which roles and shifts/);
  await fits();
  expect((await saved()).replies?.map((r) => r.outcome)).toEqual(["rates"]);
  await sheet.getByRole("button", { name: "Undo" }).tap();
  await expect(sheet.getByRole("alert")).toContainText("Undone");
  expect((await saved()).replies).toBeUndefined();

  // Pasting suggests; nothing is saved until they say so, and their words never are.
  await sheet.getByRole("textbox").fill("Sorry, not at the moment. The zebrafish tank burst.");
  await sheet.getByRole("button", { name: "Suggest an answer" }).tap();
  await expect(sheet.getByText("That sounds like Not now")).toBeVisible();
  expect((await saved()).replies).toBeUndefined();
  await sheet.getByRole("button", { name: "Yes, save that" }).tap();
  await expect(sheet.getByRole("heading", { name: "Not now" })).toBeVisible();
  expect(JSON.stringify(await saved())).not.toContain("zebrafish");
  await sheet.getByRole("button", { name: "Undo" }).tap();

  await sheet.getByRole("button", { name: /Wrong person/ }).tap();
  await sheet.getByLabel(/better email address/).fill("events@lanternrooms.example");
  await sheet.getByRole("button", { name: "Use this address" }).tap();
  await sheet.getByRole("button", { name: "Write to them" }).tap();
  await expect(page.getByRole("link", { name: "Open in my email app" })).toHaveAttribute("href", /^mailto:events@lanternrooms\.example/);
  await fits();
});
