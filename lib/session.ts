import { auth, clerkClient } from "@clerk/nextjs/server";
import { db } from "./db.ts";
import { newAgency } from "./new-agency.ts";
import type { Org } from "./types.ts";

export type Session = { userId: string; org: Org; isAdmin: boolean };

// The signed-in member and their active agency, or null when there is no active organization yet.
// The org row is created on first sight (the Clerk webhook also creates it), so a lost webhook
// never locks an agency out.
export async function session(): Promise<Session | null> {
  const { userId, orgId, orgRole } = await auth();
  if (!userId || !orgId) return null;
  const store = db();
  const role = orgRole ?? "org:member";
  let org = await store.memberOrg(userId, orgId, role);
  if (!org || !org.name) {
    const found = await clerkClient()
      .then((c) => c.organizations.getOrganization({ organizationId: orgId }))
      .catch(() => null);
    await newAgency(orgId, found?.name ?? "", found?.createdBy);
    await store.upsertMember(userId, orgId, role);
    org = (await store.getOrg(orgId))!;
  }
  return { userId, org, isAdmin: orgRole === "org:admin" };
}

export const unauthorized = () => Response.json({ error: "Sign in and choose your agency first." }, { status: 401 });
