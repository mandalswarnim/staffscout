import { test, expect } from "@playwright/test";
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

test.beforeEach(async ({ page }) => {
  await page.route("https://staff.test/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>' });
    return route.fulfill({ json: path.endsWith("turns") ? { turns: [] } : { today: [] } });
  });
  await page.goto("https://staff.test/");
  await page.addStyleTag({ content: css + "\n:root { --font-geist: system-ui; }" });
  await page.addScriptTag({ content: js });
  await page.getByRole("button", { name: "Ask", exact: true }).tap();
});

test("the mobile tab opens Ask and accepts legacy replies", async ({ page }) => {
  await page.route("**/api/app/brain", r => r.fulfill({ json: { reply: "Try the Ivy Hotel." } }));
  await page.getByLabel("Message to StaffScout").fill("Who should I call?");
  await page.getByRole("button", { name: "Send", exact: true }).tap();
  await expect(page.getByText("Try the Ivy Hotel.")).toBeVisible();
});

test("streams a reply, sends chip text and keeps the exchange on reopen", async ({ page }) => {
  const sent: string[] = [];
  await page.route("**/api/app/brain", async r => {
    expect(r.request().headers().accept).toBe("text/event-stream");
    sent.push(r.request().postDataJSON().text);
    const reply = sent.length === 1 ? {
      parts: ["I’d start with the Ivy Hotel. They’re looking for two chefs in Soho.", "Shall I draft a message for their manager?"],
      quick: [{ label: "Draft a message", send: "pitch 1" }, { label: "Show more", send: "more" }, { label: "Call instead", send: "call 1" }],
    } : { parts: ["Here’s a draft for the Ivy Hotel."] };
    const events = [{ type: "status", text: "Checking hotels…" }, { type: "delta", text: "Partial" }, { type: "done", reply }];
    await r.fulfill({ contentType: "text/event-stream", body: events.map(e => "data: " + JSON.stringify(e) + "\n\n").join("") });
  });
  const input = page.getByLabel("Message to StaffScout");
  await expect(input).toBeFocused();
  await input.fill("Any hotels in Soho hiring chefs?");
  await page.getByRole("button", { name: "Send", exact: true }).tap();
  const chip = page.getByRole("button", { name: "Draft a message" });
  await expect(chip).toBeEnabled();
  await expect(page.getByText(/Shall I draft/)).toBeVisible();
  await expect(page.getByText("Partial")).toHaveCount(0);
  expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.getByRole("dialog").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: "test-results/ask-" + page.viewportSize()!.width + ".png", scale: "css", animations: "disabled" });
  await chip.tap();
  await expect(page.getByText(/Here’s a draft/)).toBeVisible();
  expect(sent).toEqual(["Any hotels in Soho hiring chefs?", "pitch 1"]);
  await page.getByLabel("Close chat").tap();
  await page.getByRole("button", { name: "Ask", exact: true }).tap();
  await expect(page.getByText(/Here’s a draft/)).toBeVisible();
});

test("rate limiting keeps the draft and retry accepts structured JSON", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/app/brain", r => r.fulfill(++attempts === 1 ? { status: 429 } : { json: { reply: { parts: ["All done."] } } }));
  const input = page.getByLabel("Message to StaffScout");
  await input.fill("Find hotels");
  await input.press("Shift+Enter");
  await input.pressSequentially("in Soho");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("minute");
  await expect(input).toHaveValue("Find hotels\nin Soho");
  await page.getByRole("button", { name: "Try again" }).tap();
  await expect(page.getByText(/All done/)).toBeVisible();
  expect(attempts).toBe(2);
});

test("a panned keyboard leaves the composer visible and history stays put when reading", async ({ page }) => {
  await page.getByLabel("Close chat").tap();
  await page.route("**/api/app/turns", r => r.fulfill({ json: {
    turns: Array.from({ length: 30 }, (_, i) => ({ role: "agent", text: "Hotel " + i })),
  } }));
  await page.getByRole("button", { name: "Ask", exact: true }).tap();
  await expect(page.getByText("Hotel 29")).toBeInViewport();
  await page.evaluate(() => {
    const view = window.visualViewport!;
    Object.defineProperties(view, { height: { value: 415 }, offsetTop: { value: 50 } });
    view.dispatchEvent(new Event("resize"));
  });
  const input = page.getByLabel("Message to StaffScout");
  await input.fill("one\ntwo\nthree\nfour\nfive");
  await expect.poll(async () => {
    const box = (await input.boundingBox())!;
    return box.y + box.height;
  }).toBeLessThanOrEqual(465);
  expect((await input.boundingBox())!.height).toBe(96);
  let finish!: () => void;
  const ready = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/app/brain", async r => {
    await ready;
    await r.fulfill({ json: { reply: "Another hotel" } });
  });
  await input.press("Enter");
  const list = page.getByRole("region", { name: "Conversation" });
  await list.evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event("scroll")); });
  finish();
  await expect(page.getByText("New message")).toBeVisible();
  expect(await list.evaluate(el => el.scrollTop)).toBe(0);
  await page.getByText("New message").tap();
  await expect(page.getByText(/Another hotel/)).toBeInViewport();
});

test("only a rejected stream format is retried automatically", async ({ page }) => {
  const accepts: string[] = [];
  await page.route("**/api/app/brain", async route => {
    accepts.push(route.request().headers().accept);
    if (accepts.length === 1) await route.fulfill({ status: 406 });
    else if (accepts.length === 2) await route.fulfill({ json: { reply: "Try Soho." } });
    else await route.fulfill({ contentType: "text/event-stream", body: 'data: {"type":"delta","text":"Starting"}\n\n' });
  });
  const input = page.getByLabel("Message to StaffScout");
  await input.fill("Who needs chefs?");
  await input.press("Enter");
  await expect(page.getByText(/Try Soho/)).toBeVisible();
  await input.fill("Show more");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Check before");
  await expect(input).toHaveValue("Show more");
  expect(accepts).toEqual(["text/event-stream", "application/json", "text/event-stream"]);
});

test("keyboard users can open, type, escape and return to the header", async ({ page }) => {
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1100, height: 750 });
  const button = page.getByRole("button", { name: "Ask StaffScout" });
  await button.focus();
  await button.press("Enter");
  const input = page.getByLabel("Message to StaffScout");
  await expect(input).toBeFocused();
  await input.fill("Unsent");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await button.press("Enter");
  await expect(input).toHaveValue("Unsent");
});

test("copy takes only the draft and handles clipboard refusal", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (value: string) => {
        if (document.title) throw new Error("Permission denied");
        document.title = value;
      },
    } });
  });
  await page.route("**/api/app/brain", r => r.fulfill({ json: {
    reply: 'Draft for Ivy Hotel:\n\n"Hi Jo, can we help on Friday?"\n\nAsk for Jo. Reply "email 1" to send.',
  } }));
  const input = page.getByLabel("Message to StaffScout");
  await input.fill("pitch 1");
  await input.press("Enter");
  await page.getByRole("button", { name: "Copy draft" }).tap();
  await expect(page).toHaveTitle("Hi Jo, can we help on Friday?");
  await page.getByRole("button", { name: "Copied" }).tap();
  await expect(page.getByText(/copy it manually/)).toBeVisible();
});
