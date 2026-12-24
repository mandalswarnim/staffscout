import { db } from "./db.ts";

// What /api/health/ready reports. Never includes an error's own text, which can name hosts.

export type Ready = {
  ready: boolean;
  database: "ok" | "quota used up" | "unreachable";
  venuesSavedAt: string | null;
  /** True when no venue has been saved for 30 hours: the nightly run is failing. */
  nightlyLate: boolean;
  /** Which optional services have a key. Names only. */
  services: Record<string, boolean>;
};

const LATE_MS = 30 * 3600_000;
const has = (...names: string[]) => names.every((n) => !!process.env[n]);

export async function ready(now = Date.now(), store: { status(): Promise<{ venuesSavedAt: string | null }> } | null = null): Promise<Ready> {
  let database: Ready["database"] = "ok";
  let venuesSavedAt: string | null = null;
  try {
    ({ venuesSavedAt } = await (store ?? db()).status());
  } catch (e) {
    // Neon answers 402 when the plan's monthly allowance is spent.
    database = /\b402\b|quota/i.test((e as Error).message) ? "quota used up" : "unreachable";
  }
  return {
    ready: database === "ok",
    database,
    venuesSavedAt,
    nightlyLate: database === "ok" && (!venuesSavedAt || now - Date.parse(venuesSavedAt) > LATE_MS),
    services: {
      signIn: has("CLERK_SECRET_KEY"),
      payments: has("STRIPE_SECRET_KEY", "STRIPE_PRICE_STARTER", "STRIPE_WEBHOOK_SECRET"),
      ai: has("LLM_BASE_URL", "LLM_API_KEY"),
      nightlyJob: has("CRON_SECRET"),
    },
  };
}

// The public answer, kept by each server: an hour when all is well, a minute when not. However often
// it is asked, and with whatever query string, it can't keep the database awake.
let last: { ok: boolean; until: number } | undefined;
let asking: Promise<boolean> | undefined;
export async function publicReady(now = Date.now(), check: () => Promise<{ ready: boolean }> = () => ready(now)): Promise<boolean> {
  if (last && now < last.until) return last.ok;
  return (asking ??= check()
    .then(({ ready: ok }) => {
      last = { ok, until: now + (ok ? 3600_000 : 60_000) };
      return ok;
    })
    .finally(() => (asking = undefined)));
}
