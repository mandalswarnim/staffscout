import type { NextConfig } from "next";

const securityHeaders = [
  // Vercel adds HSTS without includeSubDomains; this covers clerk.staffscout... and any later subdomain.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Isolates the window from pages it opens; pop-ups (OAuth) still work.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation=(self): the dashboard's "Near me" button asks for the member's location.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["undici"],
  poweredByHeader: false,
  // Two root layouts (app/(site) for the landing page, app/(app) for the signed-in app), so the
  // 404 for unmatched URLs is app/global-not-found.tsx.
  experimental: { globalNotFound: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
