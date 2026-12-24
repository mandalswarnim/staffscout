import { createHmac, timingSafeEqual } from "node:crypto";
import type { Turn } from "./types.ts";

// Stable pseudonymous id for an iMessage handle (phone number or Apple ID email). Handles are
// never stored; members are found by this hash. Production refuses to run without a real secret,
// because a guessable key would let anyone reverse the hashes of phone numbers.
export function hashUser(handle: string): string {
  const secret = process.env.HASH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("HASH_SECRET is not set.");
  const norm = handle.trim().toLowerCase().replace(/^(\+?\d[\d\s().-]+)$/, (h) => h.replace(/[\s().-]/g, ""));
  return "u_" + createHmac("sha256", secret || "staffscout-dev").update(norm).digest("hex").slice(0, 24);
}

/** Signs text we hand to a browser and expect back unchanged (the demo's sample state). */
export function sign(text: string): string {
  const secret = process.env.HASH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("HASH_SECRET is not set.");
  return createHmac("sha256", secret || "staffscout-dev").update("signed:" + text).digest("base64url");
}
export function signed(text: string, signature: string): boolean {
  const want = Buffer.from(sign(text));
  const given = Buffer.from(signature);
  return given.length === want.length && timingSafeEqual(given, want);
}

// First names and surnames that are also ordinary words, or words our commands and venues use. Alone, they
// only count as a name when written like one: a capital, and not at the start of a sentence.
const ALSO_WORDS = new Set(
  ("will mark rose may grace art bill chase hope grant frank rich pat sue june april august summer autumn dean drew gene jack joy faith guy lance miles " +
    "max ray rob robin rusty sandy skip sunny ivy lily daisy olive ginger basil heather holly hazel ruby amber pearl jade crystal angel iris violet " +
    "cook baker butler chef king queen prince duke bishop abbot page porter carter mason potter taylor turner fisher hunter shepherd gardener farmer " +
    "bell young old short long small little large price cash money best good day knight winter snow frost rain brown white green black gray grey gold silver " +
    "hill park field fields wood woods lake river brook banks marsh moss stone rock west north south east london paris camden chelsea hackney soho street lane court hall church " +
    "bar inn hotel house club crown lamb lyon lion wolf fox bird swan read reed call pitch email edit more next list sent first last won lost help stop start new " +
    "love joyce power powers sharp strong swift noble case major banks cross ford bush berry rice bean pepper").split(" "),
);
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Swaps the given people's names for "[person 1]" before text goes to the AI provider, and back again
 * in its answer. Full names, first names and surnames count. `venues` are names to leave alone, so
 * "the Rose and Crown" survives a contact called Rose.
 */
export function nameMask(names: string[], venues: string[] = []) {
  const full = [...new Set(names.map((n) => n.trim().replace(/\s+/g, " ")).filter((n) => n.length > 1))];
  const parts = new Map<string, { name: string; whole: boolean }>();
  for (const name of full) if (name.includes(" ")) parts.set(name.toLowerCase(), { name, whole: true });
  for (const name of full) {
    const words = name.split(" ");
    for (const w of [words[0], words[words.length - 1]]) if (w.length > 1 && !parts.has(w.toLowerCase())) parts.set(w.toLowerCase(), { name: w, whole: false });
  }
  const order = [...parts.keys()];
  const longest = (list: string[]) => [...list].sort((a, b) => b.length - a.length).map((s) => escaped(s).replace(/ /g, "\\s+"));
  const keep = longest([...new Set(venues.map((v) => v.trim().replace(/\s+/g, " ")).filter((v) => v.length > 2))]);
  const word = (list: string[]) => `(?<![\\p{L}])(?:${list.join("|")})(?![\\p{L}])`;
  const find = order.length ? new RegExp(`${keep.length ? `(${word(keep)})|` : "()"}${word(longest(order))}`, "giu") : null;

  return {
    hide(text: string): string {
      if (!find) return text;
      return text.replace(find, (hit: string, venue: string | undefined, ...rest) => {
        if (venue) return hit;
        const key = hit.toLowerCase().replace(/\s+/g, " ");
        const part = parts.get(key);
        if (!part) return hit;
        const before = text.slice(0, rest.find((x) => typeof x === "number") as number);
        const starts = !before.trim() || /[.!?:\n"]\s*$/.test(before);
        if (!part.whole && (key.length < 3 || ALSO_WORDS.has(key)) && (hit[0] === hit[0].toLowerCase() || starts)) return hit;
        return `[person ${order.indexOf(key) + 1}]`;
      });
    },
    show: (text: string): string => text.replace(/\[person (\d+)\]/gi, (all, n) => parts.get(order[Number(n) - 1])?.name ?? all),
    /** `show` for text that arrives in pieces: holds back a placeholder until all of it is here. */
    showStream(onText: (text: string) => void): (piece: string) => void {
      let held = "";
      return (piece) => {
        held += piece;
        const open = held.lastIndexOf("[");
        const cut = open >= 0 && !held.includes("]", open) && held.length - open < 16 ? open : held.length;
        const out = this.show(held.slice(0, cut));
        held = held.slice(cut);
        if (out) onText(out);
      };
    },
  };
}

export function redact(text: string): string {
  return text
    .replace(/\b(?:u|web|user|org)_[0-9a-z]{16,}\b/gi, "[id]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]");
}

// What a conversation view may show. Builds a new object so no other stored field can leak,
// and redacts again in case a turn was stored without it.
export function publicTurn(t: Turn) {
  return { at: t.at, role: t.role, text: redact(t.text) };
}
