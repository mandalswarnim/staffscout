import type { NextRequest } from "next/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { db } from "@/lib/db.ts";
import { newAgency } from "@/lib/new-agency.ts";
import { stripe } from "@/lib/stripe.ts";
export const dynamic = "force-dynamic";

// Keeps agencies and members in step with Clerk. Subscribe in the Clerk dashboard to:
// organization.created, organization.updated, organization.deleted,
// organizationMembership.created, organizationMembership.updated, organizationMembership.deleted,
// user.deleted. Signed with CLERK_WEBHOOK_SIGNING_SECRET.
export async function POST(req: NextRequest) {
  let evt;
  try {
    evt = await verifyWebhook(req);
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const store = db();
  const svixId = req.headers.get("svix-id");
  if (svixId && !(await store.firstTime(`clerk:${svixId}`))) return Response.json({ ok: true, duplicate: true });

  try {
    switch (evt.type) {
      case "organization.created":
      case "organization.updated":
        await newAgency(evt.data.id, evt.data.name, evt.data.created_by);
        break;
      case "organization.deleted": {
        const id = evt.data.id;
        if (!id) break;
        // Stop billing before the agency's data goes.
        const org = await store.getOrg(id);
        if (org?.stripeSubscriptionId && !["canceled", "incomplete_expired"].includes(org.subStatus ?? "")) {
          await stripe().subscriptions.cancel(org.stripeSubscriptionId);
        }
        await store.deleteOrg(id);
        break;
      }
      case "organizationMembership.created":
      case "organizationMembership.updated":
        await newAgency(evt.data.organization.id, evt.data.organization.name, evt.data.organization.created_by);
        if (evt.data.public_user_data?.user_id) {
          await store.upsertMember(evt.data.public_user_data.user_id, evt.data.organization.id, evt.data.role);
        }
        break;
      case "organizationMembership.deleted":
        if (evt.data.public_user_data?.user_id) {
          await store.removeMember(evt.data.public_user_data.user_id, evt.data.organization.id);
        }
        break;
      case "user.deleted":
        if (evt.data.id) await store.removeUser(evt.data.id);
        break;
    }
  } catch (e) {
    if (svixId) await store.forget(`clerk:${svixId}`);
    console.error("clerk webhook failed", evt.type, (e as Error).message);
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true });
}
