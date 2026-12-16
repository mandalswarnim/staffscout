import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Clerk's Frontend API host is base64-encoded in the publishable key
// (production: clerk.staffscout.swarnimmandal.me; development: *.clerk.accounts.dev).
function clerkHost(): string {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  try {
    const host = Buffer.from(key.replace(/^pk_(live|test)_/, ""), "base64").toString().replace(/\$$/, "");
    if (/^[a-z0-9.-]+$/i.test(host)) return `https://${host}`;
  } catch {}
  return "https://*.clerk.accounts.dev";
}
const clerk = clerkHost();

// Dashboard map tiles (lib/tiles.ts): OpenStreetMap unless NEXT_PUBLIC_MAP_TILES names another provider.
function tilesOrigin(): string {
  try {
    return new URL((process.env.NEXT_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png").replace(/[{}]/g, "")).origin;
  } catch {
    return "https://tile.openstreetmap.org";
  }
}

// Sent as Report-Only for now: violations are logged in the browser console but nothing is blocked.
// Once sign-in, sign-up, onboarding, settings and billing show no reports, rename the header to
// Content-Security-Policy to enforce it.
const csp = [
  "default-src 'self'",
  // 'unsafe-inline' is needed for Next's inline bootstrap without nonces.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} ${clerk} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline' https://api.fontshare.com https://fonts.googleapis.com",
  "font-src 'self' data: https://cdn.fontshare.com https://fonts.gstatic.com",
  `img-src 'self' data: blob: https://img.clerk.com ${tilesOrigin()}`,
  `connect-src 'self' ${clerk} https://clerk-telemetry.com`,
  "frame-src https://challenges.cloudflare.com", // Clerk bot protection (Turnstile)
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  // Billing forms post to /api/billing/*, which redirect to Stripe Checkout / the customer portal.
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy-Report-Only", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation=(self): the dashboard's "Near me" button asks for the member's location.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
