import { test, expect, devices } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

// Exercise the real shell controls and stylesheet without a Clerk session or a test route in Next.
let js: string, css: string;
test.beforeAll(async () => {
  const bundle = await build({
    stdin: { contents: `
      import { createRoot } from "react-dom/client";
      import { AskProvider, AskButton } from "./components/app/ask.tsx";
      import MobileTabs from "./components/app/mobile-tabs.tsx";
      createRoot(document.getElementById("root")).render(<AskProvider><AskButton /><MobileTabs /></AskProvider>);
    `, resolveDir: process.cwd(), loader: "tsx" },
    alias: { "next/navigation": "./tests/mobile/navigation.ts", "next/link": "./tests/mobile/navigation.ts" },
    bundle: true, write: false, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  });
  js = bundle.outputFiles[0].text;
  const from = resolve("app/(app)/app.css");
  css = (await postcss([tailwind()]).process(readFileSync(from, "utf8"), { from })).css;
});

test.use({ ...devices["Pixel 7"], channel: "chromium" });
test.beforeEach(async ({ page }) => {
  await page.route("https://staff.test/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>' });
    return route.fulfill({ json: path.endsWith("turns") ? { turns: [] } : { today: [] } });
  });
  await page.goto("https://staff.test/");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: js });
  await page.getByRole("button", { name: "Ask", exact: true }).tap();
});

test("the mobile tab opens Ask and accepts legacy replies", async ({ page }) => {
  await page.route("**/api/app/brain", r => r.fulfill({ json: { reply: "Try the Ivy Hotel." } }));
  await page.getByLabel("Message to StaffScout").fill("Who should I call?");
  await page.getByRole("button", { name: "Send", exact: true }).tap();
  await expect(page.getByText("Try the Ivy Hotel.")).toBeVisible();
});
