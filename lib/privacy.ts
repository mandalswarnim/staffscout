import { createHmac } from "node:crypto";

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
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]");
}
