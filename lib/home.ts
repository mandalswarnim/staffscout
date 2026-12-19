// Where the home page sends a visitor. Signed-in members go straight to their dashboard (or to
// onboarding until they have an agency); everyone else, search engines included, gets the landing
// page. "/?home" shows the landing page to a signed-in member too.
export function homeRedirect(path: string, search: URLSearchParams, who: { userId?: string | null; orgId?: string | null }): string | null {
  if (path !== "/" || !who.userId || search.has("home")) return null;
  return who.orgId ? "/dashboard" : "/onboarding";
}
