import type { QuickReply, Reply } from "./types.ts";

// Replies for iMessage, which shows plain text only: each part is a bubble, and the quick replies
// become one natural numbered line at the end of the last bubble ("Reply 1 to send it, 2 to make it
// shorter or 3 to get the call script."). A reply of "2" then maps back to the second quick reply.

const MAX_BUBBLES = 3;
const MAX_CHARS = 900; // a quoted draft can be long; anything past this is cut

/** Markdown an LLM might add, as plain text. */
export function plain(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/```[a-z]*\n?|```/gi, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, "$1$2")
    .replace(/(^|\s)\*(\S[^*\n]*?)\*(?=\s|[.,!?]|$)/g, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1 ($2)")
    .replace(/^\s*[*+]\s+/gm, "- ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const cap = (s: string, max = MAX_CHARS) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** "Reply 1 to send it, 2 to make it shorter or 3 to get the call script." */
export function numbered(quick: QuickReply[]): string {
  const items = quick.slice(0, 3).map((q, i) => `${i + 1} to ${lowerFirst(q.label.replace(/[.!?]+$/, ""))}`);
  if (!items.length) return "";
  const joined = items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
  return `Reply ${joined}.`;
}

/** The bubbles to send, in order. */
export function forIMessage(reply: Reply): string[] {
  let parts = reply.parts.map(plain).filter(Boolean);
  if (parts.length > MAX_BUBBLES) parts = [...parts.slice(0, MAX_BUBBLES - 1), parts.slice(MAX_BUBBLES - 1).join("\n\n")];
  if (!parts.length) parts = ["Sorry, something went wrong there. Try again in a moment."];
  const options = reply.quick?.length ? numbered(reply.quick) : "";
  const out = parts.map((p) => cap(p));
  if (options) out[out.length - 1] = `${cap(out[out.length - 1], MAX_CHARS - options.length - 2)}\n\n${options}`;
  return out;
}

/** The reply as one text, for callers that show a single message. */
export const asText = (reply: Reply) => reply.parts.join("\n\n");
