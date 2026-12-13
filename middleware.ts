import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Everything an agency sees or changes needs a signed-in member. The landing page, its demo,
// health check and the three webhooks (which check their own signatures) stay public.
const isPrivate = createRouteMatcher([
  "/dashboard(.*)",
  "/settings(.*)",
  "/onboarding(.*)",
  "/api/app(.*)",
  "/api/dashboard(.*)",
  "/api/billing(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  if (isPrivate(req)) await auth.protect();
});

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"],
};
