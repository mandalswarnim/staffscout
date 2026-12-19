import { redirect } from "next/navigation";
import Shell from "@/app/shell.tsx";
import LinkPhone from "./link.tsx";
import { access } from "@/lib/billing.ts";
import { db } from "@/lib/db.ts";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings: StaffScout" };

const NOTICES: Record<string, string> = {
  saved: "Saved.",
  welcome: "Your 7-day free trial has started. Fill in your agency details, then connect your iMessage.",
  success: "Thanks: your subscription is set up. It can take a few seconds to show here.",
  cancelled: "Checkout was cancelled. Nothing was charged.",
  email: "That email address doesn’t look right.",
  admin: "Only an agency admin can change billing or the agency profile.",
};

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const q = await searchParams;
  const notice = [q.saved && "saved", q.welcome && "welcome", q.billing, q.error].find((k) => k && NOTICES[k]);
  const { org, isAdmin } = me;
  const a = access(org);
  const linked = await db().isLinked(me.userId, org.id);
  const subscribed = !!org.subStatus && !["canceled", "incomplete_expired"].includes(org.subStatus);
  const ro = !isAdmin;

  return (
    <Shell current="settings" access={a}>
      <div className="wrap">
        <div className="pagehead"><div><h1>Settings</h1><p>{org.name || "Your agency"}</p></div></div>
        {notice && <p className="banner" role="status">{NOTICES[notice]}</p>}

        <div className="settings">
          <section aria-labelledby="imsg-h">
            <h2 id="imsg-h">Your iMessage</h2>
            <p className="note">Connect your iPhone to use StaffScout by text, and get the best new venues each morning.</p>
            <LinkPhone linked={linked} />
            <ul className="tips">
              <li>Text &ldquo;hotels hiring chefs in Soho&rdquo; to find venues from anywhere.</li>
              <li>Text &ldquo;pitch 1&rdquo; and the message lands in your texts.</li>
              <li>Text &ldquo;morning off&rdquo; to stop the morning message.</li>
            </ul>
          </section>

          <section aria-labelledby="reports-h">
            <h2 id="reports-h">Reports</h2>
            <p className="note">New venues by day, your week and your wins.</p>
            <div className="actions"><a href="/dashboard/reports" className="btn btn--card">Open reports</a></div>
          </section>

          <section aria-labelledby="profile-h">
            <h2 id="profile-h">Agency profile</h2>
            <p className="note">Used in every pitch, email and call script your team sends.{ro && " Only an admin can change it."}</p>
            <form className="form" method="post" action="/api/app/profile">
              <fieldset disabled={ro} className="form">
                <div className="field">
                  <label htmlFor="name">Agency name</label>
                  <input type="text" id="name" name="name" defaultValue={org.name} maxLength={80} required />
                </div>
                <div className="field">
                  <label htmlFor="senderName">Name to sign pitches with</label>
                  <input type="text" id="senderName" name="senderName" defaultValue={org.senderName} maxLength={60} required />
                </div>
                <div className="field">
                  <label htmlFor="pitch">What you supply</label>
                  <textarea id="pitch" name="pitch" defaultValue={org.pitch} maxLength={300} placeholder="London hospitality and security staffing: chefs, waitstaff, bartenders and SIA-licensed security, often within 24 hours." />
                </div>
                <div className="field">
                  <label htmlFor="proof">Proof point (optional)</label>
                  <input type="text" id="proof" name="proof" defaultValue={org.proof} maxLength={200} />
                  <small>Added to every pitch word for word. Only name clients you’re allowed to name.</small>
                </div>
                <div className="field">
                  <label htmlFor="replyTo">Agency email</label>
                  <input type="email" id="replyTo" name="replyTo" defaultValue={org.replyTo} maxLength={200} />
                  <small>Venue replies come here. Needed before any email goes to a venue.</small>
                </div>
                <label className="check">
                  <input type="checkbox" name="outreachLive" defaultChecked={org.outreachLive} />
                  <span>Send emails to venues. Every email says who it’s from and offers an opt-out. When someone replies “unsubscribe”, text “block their@email.com”. Untick for test mode: every email comes to your own inbox instead.</span>
                </label>
                <div className="actions"><button type="submit" className="btn btn--ink">Save</button></div>
              </fieldset>
            </form>
          </section>

          <section aria-labelledby="team-h">
            <h2 id="team-h">Team</h2>
            <p className="note">Everyone in your agency shares one pipeline. Invite colleagues, then each connects their own iMessage.</p>
            <div className="actions"><a href="/settings/team" className="btn btn--card">Manage team</a></div>
          </section>

          <section aria-labelledby="billing-h" id="billing">
            <h2 id="billing-h">Plan and billing</h2>
            <p className="note">
              {subscribed
                ? `Subscription: ${org.subStatus?.replace("_", " ")}${org.periodEnd ? `, renews or ends ${new Date(org.periodEnd).toLocaleDateString("en-GB")}` : ""}.`
                : a.state === "trial"
                  ? `Free trial until ${new Date(org.trialEndsAt).toLocaleDateString("en-GB")}. Subscribe any time; you won’t be charged until the trial ends.`
                  : "No active subscription."}
            </p>
            {isAdmin ? (
              <div className="actions">
                {!subscribed && (
                  <form method="post" action="/api/billing/checkout"><button type="submit" className="btn btn--ink">Subscribe</button></form>
                )}
                {org.stripeCustomerId && (
                  <form method="post" action="/api/billing/portal"><button type="submit" className="btn btn--card">Invoices and card</button></form>
                )}
              </div>
            ) : (
              <p className="note">Ask an agency admin to manage billing.</p>
            )}
          </section>
        </div>
      </div>
    </Shell>
  );
}
