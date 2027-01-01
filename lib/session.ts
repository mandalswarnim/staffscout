import { auth, clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { access, blockedMessage } from "./billing.ts";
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
    await newAgency(orgId, found?.name ?? "");
    await store.upsertMember(userId, orgId, role);
    org = (await store.getOrg(orgId))!;
  }
  return { userId, org, isAdmin: orgRole === "org:admin" };
}

/**
 * For pages that show venues or progress: the member, once their agency has a card on file. Anyone else
 * goes to Billing. Call it in every such page: a layout doesn't run again when moving between pages.
 */
export async function memberWithAccess(): Promise<Session> {
  const me = await session();
  if (!me) redirect("/onboarding");
  if (!access(me.org).ok) redirect("/settings/billing");
  return me;
}

/** For routes that return the agency's venues, progress or chat, when access() says no. */
export const cardNeeded = (org: Org) => Response.json({ error: blockedMessage(org) }, { status: 402 });
export const unauthorized = () => Response.json({ error: "Sign in and choose your agency first." }, { status: 401 });
