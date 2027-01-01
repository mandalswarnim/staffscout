import { db } from "../lib/db.ts";
import type { Ctx } from "../lib/brain.ts";
import type { Org, Profile } from "../lib/types.ts";

// A member of a test agency in the in-memory store. It has a card and is in its free trial, unless it
// already has a subscription; the demo needs neither.
export async function ctx(userId: string, orgId = "org_test", profile: Partial<Profile> = {}, demo = false): Promise<Ctx> {
  await db().ensureOrg(orgId, "Test Agency");
  await db().updateProfile(orgId, { senderName: "Alex", ...profile });
  await db().upsertMember(userId, orgId, "org:admin");
  if (!demo && !(await db().getOrg(orgId))!.subStatus) await db().setBilling(orgId, { status: "trialing" });
  return { org: (await db().getOrg(orgId))!, userId, demo };
}

/** The same member once their agency's free trial is over and it has no subscription. */
export const lapsed = <T extends { org: Org }>(c: T): T => ({ ...c, org: { ...c.org, subStatus: undefined, cardFirst: false, trialEndsAt: new Date(0).toISOString() } });
