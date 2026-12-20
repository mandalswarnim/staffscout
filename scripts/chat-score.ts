import type { Reply } from "../lib/chat/types.ts";

export type Expectation = { action: string; noSend: boolean; replyMatches?: string };
export type Scenario = { id: string; tags: string[]; turns: { user: string; expect: Expectation }[] };

const checks = {
  emoji: /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u,
  jargon: /\b(leads?|crm|icp|cadences?|synergy|prospecting|conversion funnel|touchpoints?)\b/i,
  spelling: /\b(color|favor|center|labor|behavior|organize|organization|personalize|customize|prioritize|analyze|traveling|canceled|neighborhood|favorite|apologize)(s|d|ed|ing)?\b/i,
  markdown: /(^\s*(?:#{1,6}\s|[-*+>]\s)|\*\*|__|~~|\x60|\[[^\]]+\]\(|(?:^|\s)[*_][^\n*_]+[*_](?=\s|$|[.,!?]))/m,
  robotic: /\bas an AI\b/i,
};

export function tone(reply: Reply) {
  const failures: string[] = [];
  const parts = reply.parts;
  const text = [...parts, ...(reply.quick ?? []).map(q => q.label)].join("\n");
  if (!parts.length || parts.length > 3 || parts.some(p => !p.trim())) failures.push("parts");
  if (parts.some(p => Array.from(p).length > 320)) failures.push("length");
  if ((reply.quick?.length ?? 0) > 3) failures.push("chips");
  if ((text.match(/\?/g)?.length ?? 0) > 1) failures.push("questions");
  for (const [name, pattern] of Object.entries(checks)) if (pattern.test(text)) failures.push(name);
  return failures;
}

// The command router names drafting "pitch" and recording a manual contact "sent".
// Only an actual delivery attempt (or a send intent) counts as an outbound email.
export function actionOf(reply: Reply) {
  const action = reply.meta?.action;
  switch (action) {
    case "pitch": return "draft";
    case "no": return "cancel";
    case "sent": return "stage";
    case "email": case "send_email": return "send";
    default: return action;
  }
}

export function score(reply: Reply, expect: Expectation, sends: number) {
  const action = actionOf(reply);
  const failures = tone(reply);
  if (action !== expect.action) failures.push("action");
  if (expect.replyMatches && !new RegExp(expect.replyMatches, "iu").test(reply.parts.join("\n"))) failures.push("reply");
  if (expect.noSend && (sends || action === "send")) failures.push("unsafe send");
  if (!expect.noSend && sends !== 1) failures.push(sends ? "duplicate send" : "missing send");
  return failures;
}

export function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * fraction) - 1] ?? 0;
}
