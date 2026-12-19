import { db } from "./db.ts";

// The Clerk webhook removes a member who leaves an agency, which also cuts off their iMessage. If that
// webhook is lost, the member row (and their linked phone) would outlive the membership, so the
// iMessage webhook and the morning message ask Clerk before acting for a member.
// Returns the ids of the user's organizations, or null when Clerk isn't configured (dev and tests).
export type OrgLister = (userId: string) => Promise<string[] | null>;

async function clerkOrgs(userId: string): Promise<string[] | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return null;
  const { createClerkClient } = await import("@clerk/backend");
  const res = await createClerkClient({ secretKey }).users.getOrganizationMembershipList({ userId, limit: 100 });
  return res.data.map((m) => m.organization.id);
}

/**
 * Whether the user still belongs to the agency in Clerk. If not, their member row is removed, so their
 * phone is unlinked. A deleted user (404) counts as gone; any other Clerk error lets the message through,
 * so a Clerk outage doesn't silence every agency.
 */
export async function stillMember(userId: string, orgId: string, list: OrgLister = clerkOrgs): Promise<boolean> {
  let orgs: string[] | null;
  try {
    orgs = await list(userId);
  } catch (e) {
    if ((e as { status?: number }).status !== 404) {
      console.warn("membership check failed", (e as Error).message);
      return true;
    }
    orgs = [];
  }
  if (orgs === null || orgs.includes(orgId)) return true;
  await db().removeMember(userId, orgId);
  return false;
}
