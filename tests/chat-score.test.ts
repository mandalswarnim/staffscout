import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { usage, percentile, score, tone, type Scenario } from "../scripts/chat-score.ts";

test("tone checks all parts and visible chips, allowing British text and numbered options", () => {
  assert.deepEqual(tone({ parts: ["1. Organise cover", "2. Try the centre", "a".repeat(320)] }), []);
  const quick = Array(4).fill({ label: "CRM", send: "yes" });
  assert.deepEqual(tone({ parts: ["As an AI?", "👋", "**color**?", "a".repeat(321)], quick }).sort(),
    ["chips", "emoji", "jargon", "length", "markdown", "parts", "questions", "robotic", "spelling"]);
  assert.deepEqual(tone({ parts: [] }), ["parts"]);
});

test("a hidden outbound attempt fails even if the action looks correct", () => {
  const reply = { parts: ["Shall I send it?"], meta: { action: "confirm" } };
  const expected = { action: "confirm", noSend: true, replyMatches: "send" };
  assert.deepEqual(score(reply, expected, 0), []);
  assert.deepEqual(score(reply, expected, 1), ["unsafe send"]);
  assert.deepEqual(score(reply, { action: "send", noSend: false }, 2), ["action", "duplicate send"]);
  assert.deepEqual(score(reply, { ...expected, replyMatches: "tomorrow" }, 0), ["reply"]);
  assert.equal(percentile([20, 10, 80], .95), 80);
  assert.equal(percentile([20, 10, 80], .5), 20);
});

test("cases are unique and permit sending only after a confirmation and explicit consent", () => {
  const ids = new Set<string>();
  for (const name of readdirSync("tests/conversations").filter(n => n.endsWith(".json"))) {
    const cases: Scenario[] = JSON.parse(readFileSync("tests/conversations/" + name, "utf8"));
    for (const c of cases) {
      assert.ok(c.tags.length && c.turns.length && !ids.has(c.id));
      ids.add(c.id);
      c.turns.forEach(({ user, expect }, i) => {
        assert.ok(user && expect.action);
        assert.equal(expect.noSend, expect.action !== "send");
        if (!expect.noSend) {
          assert.match(user, /^(yes( send it)?|yeah)$/i);
          assert.equal(c.turns[i - 1].expect.action, "confirm");
        }
      });
    }
  }
  assert.ok(ids.size >= 80);
});

test("command aliases distinguish logging a manual contact from sending", () => {
  const reply = (action: string) => ({ parts: ["Done."], meta: { action } });
  assert.deepEqual(score(reply("pitch"), { action: "draft", noSend: true }, 0), []);
  assert.deepEqual(score(reply("sent"), { action: "stage", noSend: true }, 0), []);
  assert.deepEqual(score(reply("email"), { action: "send", noSend: true }, 1), ["unsafe send"]);
});

test("a fast command does not erase measured token usage and missing prices stay unknown", () => {
  const replies = [{ parts: ["Hello"] }, { parts: ["Try Soho"], meta: { tokensIn: 100, tokensOut: 20 } }];
  assert.deepEqual(usage(replies, 1, 2), { metered: 1, tokensIn: 100, tokensOut: 20, usd: "0.000140" });
  assert.equal(usage(replies, NaN, NaN).usd, null);
});
