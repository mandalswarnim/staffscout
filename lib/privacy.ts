import { createHmac } from "node:crypto";
import type { Turn } from "./types.ts";

// Stable pseudonymous id for a phone number; raw numbers are never stored.
export function hashUser(handle: string): string {
  const secret = process.env.HASH_SECRET || process.env.LINQ_WEBHOOK_SECRET || "staffscout-dev";
  return "u_" + createHmac("sha256", secret).update(handle.trim()).digest("hex").slice(0, 24);
}

// The public web tester gets its own namespace, so it can never reach an iMessage user's data.
export function hashWebUser(name: string): string {
  return "web_" + hashUser(`web:${name}`).slice(2);
}

// Real outreach is only ever allowed for iMessage users.
export function canSendOutreach(user: string): boolean {
  return user.startsWith("u_");
}

export function redact(text: string): string {
  return text
    .replace(/\b(?:u|web)_[0-9a-z]{16,}\b/gi, "[id]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]");
}

// What the public mirror may show. Builds a new object so no other stored field can leak,
// and redacts again in case a turn was stored without it.
export function publicTurn(t: Turn) {
  return { at: t.at, role: t.role, text: redact(t.text) };
}
