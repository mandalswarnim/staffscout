// Next 16 calls this file proxy.ts (it was middleware.ts). It runs before every matched request.
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { homeRedirect } from "./lib/home.ts";

// Everything an agency sees or changes needs a signed-in member. The landing page, its demo,
// health check and the webhooks (which check their own signatures) stay public.
const isPrivate = createRouteMatcher([
  "/dashboard(.*)",
  "/settings(.*)",
  "/onboarding(.*)",
  "/api/app(.*)",
  "/api/dashboard(.*)",
  "/api/billing(.*)",
]);

// Dashboard map tiles (lib/tiles.ts): OpenStreetMap unless NEXT_PUBLIC_MAP_TILES names another provider.
function tilesOrigin(): string {
  try {
    return new URL((process.env.NEXT_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png").replace(/[{}]/g, "")).origin;
  } catch {
    return "https://tile.openstreetmap.org";
  }
}

export default clerkMiddleware(async (auth, req) => {
  if (isPrivate(req)) await auth.protect();
  if (req.nextUrl.pathname === "/") {
    const to = homeRedirect(req.nextUrl.pathname, req.nextUrl.searchParams, await auth());
    if (to) return NextResponse.redirect(new URL(to, req.url));
  }
}, {
  contentSecurityPolicy: {
    strict: true,
    directives: {
      "style-src": ["https://api.fontshare.com", "https://fonts.googleapis.com"],
      "font-src": ["self", "data:", "https://cdn.fontshare.com", "https://fonts.gstatic.com"],
      "img-src": ["data:", "blob:", tilesOrigin()],
      "frame-ancestors": ["none"],
      "object-src": ["none"],
      "base-uri": ["self"],
      "form-action": ["https://checkout.stripe.com", "https://billing.stripe.com"],
    },
  },
});

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"],
};
