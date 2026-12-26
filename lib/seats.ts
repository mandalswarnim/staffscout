// How many people an agency's plan covers, enforced by Clerk (it refuses an invitation past the
// limit). Nobody is ever removed: an agency that already has more people keeps them.
export async function syncSeats(orgId: string, seats: number): Promise<void> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey || !orgId.startsWith("org_")) return;
  const { createClerkClient } = await import("@clerk/backend");
  const { organizations } = createClerkClient({ secretKey });
  const org = await organizations.getOrganization({ organizationId: orgId, includeMembersCount: true });
  const max = Math.max(seats, org.membersCount ?? 0);
  if (org.maxAllowedMemberships !== max) await organizations.updateOrganization(orgId, { maxAllowedMemberships: max });
}

/** People in the agency, counting invitations not yet accepted. Null when Clerk isn't set up (local, tests). */
export async function headcount(orgId: string): Promise<number | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey || !orgId.startsWith("org_")) return null;
  const { createClerkClient } = await import("@clerk/backend");
  const { organizations } = createClerkClient({ secretKey });
  const [org, invited] = await Promise.all([
    organizations.getOrganization({ organizationId: orgId, includeMembersCount: true }),
    organizations.getOrganizationInvitationList({ organizationId: orgId, status: ["pending"], limit: 1 }),
  ]);
  if (org.membersCount == null) throw new Error("Clerk gave no member count");
  return org.membersCount + invited.totalCount;
}
