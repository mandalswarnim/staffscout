import { db } from "../lib/db.ts";
import type { Ctx } from "../lib/brain.ts";
import type { Profile } from "../lib/types.ts";

// A member of a test agency in the in-memory store.
export async function ctx(userId: string, orgId = "org_test", profile: Partial<Profile> = {}, demo = false): Promise<Ctx> {
  await db().ensureOrg(orgId, "Test Agency");
  await db().updateProfile(orgId, { senderName: "Alex", ...profile });
  await db().upsertMember(userId, orgId, "org:admin");
  return { org: (await db().getOrg(orgId))!, userId, demo };
}
