import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

// The message sheet: members send from their own email, and only "I've sent it" records it.
let js: string, css: string;
const message = {
  id: "v1", company: "Ivy Hotel", email: "jobs@ivy.co.uk", subject: "Temporary staff cover for Ivy Hotel", text: "Hi there, could we help?",
  signOff: "Best regards,\nSam\nBright Staff", optOut: 'If you\'d rather not hear from us, reply "unsubscribe".', status: "drafted",
};
test.beforeAll(async () => {
  const bundle = await build({
    stdin: { contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import MessageSheet from "./app/(app)/(shell)/dashboard/message-sheet.tsx";
      function Page() {
        const [target, setTarget] = useState({ id: "v1", company: "Ivy Hotel" });
        return <MessageSheet target={target} profile={{ ready: true, name: "Bright Staff", senderName: "Sam", canEdit: true }} onClose={() => setTarget(null)} />;
      }
      createRoot(document.getElementById("root")).render(<Page />);
    `, resolveDir: process.cwd(), loader: "tsx" },
    alias: { "next/navigation": "./tests/mobile/navigation.ts", "next/link": "./tests/mobile/navigation.ts" },
    bundle: true, write: false, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  });
  js = bundle.outputFiles[0].text;
  const from = resolve("app/(app)/app.css");
  css = (await postcss([tailwind()]).process(readFileSync(from, "utf8"), { from })).css;
});

test("copying and opening save the edits but never mark it sent; only the member's word does", async ({ page }, info) => {
  const acts: { verb: string; subject?: string; draft?: string }[] = [];
  await page.route("https://staff.test/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>' });
    if (path.endsWith("/act") && route.request().method() === "POST") acts.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, reply: "", message } });
  });
  await page.goto("https://staff.test/");
  await page.addStyleTag({ content: css + "\n:root { --font-geist: system-ui; }" });
  await page.addScriptTag({ content: `Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } } });` + js });

  const box = page.getByRole("textbox", { name: /message/i });
  await expect(box).toHaveValue(message.text);
  await box.fill("Hi there, it's Sam. Need chefs?");
  const link = page.getByRole("link", { name: "Open in my email app" });
  const href = (await link.getAttribute("href"))!;
  expect(href.startsWith("mailto:jobs@ivy.co.uk?subject=Temporary%20staff%20cover")).toBe(true);
  expect(decodeURIComponent(href)).toContain("it's Sam. Need chefs?");
  expect(decodeURIComponent(href)).toContain("unsubscribe");
  await expect(page.getByRole("link", { name: "Gmail" })).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("button", { name: /^send$/i })).toHaveCount(0);

  await page.getByRole("button", { name: "Copy message" }).tap();
  await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toContain("Best regards,\nSam");
  expect(acts.map((a) => a.verb)).not.toContain("sent");
  expect(acts.find((a) => a.verb === "save")?.draft).toBe("Hi there, it's Sam. Need chefs?");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/message-${info.project.name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "I’ve sent it" }).tap();
  await expect(page.getByText("Logged.")).toBeVisible();
  expect(acts.filter((a) => a.verb === "sent")).toHaveLength(1);
});
