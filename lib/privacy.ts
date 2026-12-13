import { createHmac } from "node:crypto";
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
