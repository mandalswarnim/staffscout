import { createHmac } from "node:crypto";

// Merry Shipmas "Connect your app" Linq snippet: counts each sender once by a keyed hash.
// The phone number itself is never sent.
const warned = new Set<string>();
function warnOnce(reason: string) {
  if (warned.has(reason)) return;
  warned.add(reason);
  console.warn("Shipmas Linq tracking: " + reason);
}

export function trackShipmasUser(sender: string): Promise<unknown> {
  const key = (process.env.MS_INGEST_KEY || "").trim();
  const raw = String(sender || "").trim();
  if (!raw) return Promise.resolve();
  if (!key) {
    warnOnce("Set MS_INGEST_KEY on your server from Connect your app.");
    return Promise.resolve();
  }
  const digest = createHmac("sha256", key).update(`staffscout-0939fc:linq:${raw}`).digest("hex");
  return fetch("https://app.merryshipmas.com/api/v1/public/users", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-MS-Ingest-Key": key },
    body: JSON.stringify({ project_id: "staffscout-0939fc", channel: "linq", hashed_person_id: `u_${digest.slice(0, 24)}` }),
    signal: AbortSignal.timeout(3000),
    redirect: "error",
  })
    .then((response) => {
      if (!response.ok) warnOnce("HTTP error. Check the project and ingest key.");
    })
    .catch(() => warnOnce("Network error. Check server connectivity."));
}
