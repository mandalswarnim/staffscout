import { access, keepsTrial, needsCard, subscriptionsOpen } from "./billing.ts";
import { cap, LIMITS, type UsageKind } from "./limits.ts";
import { nextPlanOf, planOf, planOfPrice, PLANS, priceOf, seatsOf, sells, TRIAL_DAYS, type Plan } from "./plans.ts";
import type { Org } from "./types.ts";

// What Settings → Billing says and offers for one agency. No Stripe or database calls, so every
// state can be tested. The routes check everything again: this only decides what to show.

export const PLAN_NAMES: Record<Plan, string> = { starter: "Starter", team: "Team" };
export const peopleWords = (seats: number) => (seats === 1 ? "one person" : `up to ${seats} people`);

export type State = "none" | "active" | "ending" | "moving" | "failed";
/** A form the page posts: where to, and its one field. */
export type Action = { label: string; to: "checkout" | "plan" | "portal"; field?: [name: string, value: string] };
export type PlanCard = {
  plan: Plan; name: string; price: number; people: string; current: boolean;
  action?: Action;
  /** Said in place of a button. `team` links to the Team page. */
  note?: string; team?: boolean;
};
export type Meter = { label: string; used: number; limit: number };
export type BillingView = {
  state: State; title: string; badge: string; price?: number; detail: string;
  /** The one thing to do about the state above, then the quieter ones. */
  main?: Action; manage?: Action; cancel?: Action;
  plans: PlanCard[]; included: string[]; meters: Meter[]; resets: string; isAdmin: boolean;
};

/** Whether Stripe has a subscription for them, in whatever state. The checkout route asks the same. */
export const hasSubscription = (org: Pick<Org, "subStatus">) => !!org.subStatus && !["canceled", "incomplete_expired"].includes(org.subStatus);

export const dateWords = (iso: string | number) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

type Input = { org: Org; isAdmin: boolean; used: Record<UsageKind, number>; people: number | null; now?: number; /** this member has used their free trial in another agency */ hadTrial?: boolean };

export function billingView({ org, isAdmin, used, people, now = Date.now(), hadTrial = false }: Input): BillingView {
  const subscribed = hasSubscription(org);
  const plan = planOf(org);
  const known = !org.priceId ? null : planOfPrice(org.priceId); // only quote a price we know is theirs
  const open = subscriptionsOpen(org);
  const a = access(org, now);
  const next = nextPlanOf(org);
  const start = needsCard(org, now);
  const freeStart = start && (!hadTrial || keepsTrial(org, now));
  const card: Action = { label: "Update card", to: "portal", field: ["step", "card"] };

  let state: State, title: string, badge: string, detail: string, main: Action | undefined;
  if (!subscribed) {
    const closed = "Subscriptions aren’t open yet.";
    if (start) {
      state = "none"; title = "Free trial"; badge = keepsTrial(org, now) ? "Needs a card" : "Not started";
      detail = !open ? `${closed} We’ll ask for a card before your trial can start.`
        // A trial that began without a card, before one was always needed: it keeps its end date.
        : keepsTrial(org, now) ? `Choose a plan and add a card to carry on with your trial. Nothing is charged today. Your first payment is taken on ${dateWords(org.trialEndsAt)}, unless you cancel before then.`
        : freeStart
        ? `Choose a plan and add a card to start your ${TRIAL_DAYS} free days. Nothing is charged today. Your first payment is taken when the trial ends, unless you cancel before then.`
        : "You’ve already had a free trial, so your first month starts, and is charged, when you choose a plan.";
    } else if (org.trialRefused && org.subStatus === "canceled") {
      state = "none"; title = "No plan"; badge = "Not started";
      detail = `This free trial didn’t start, because you or this card have already had one. Nothing was charged. ${open ? "To carry on, choose a plan: your first month starts, and is charged, today." : closed}`;
    } else {
      state = "none"; title = "No plan"; badge = "Ended";
      detail = `${org.subStatus ? "Your plan has ended" : "Your free trial has ended"}, so StaffScout is paused. Your venues and progress are kept. ${open ? "Choose a plan to carry on." : closed}`;
    }
  } else {
    title = known || !org.priceId ? PLAN_NAMES[plan] : "Your plan";
    if (!["active", "trialing"].includes(org.subStatus!)) {
      state = "failed"; badge = "Payment failed"; main = card;
      detail = a.state === "grace" ? `Your last payment didn’t go through. Update your card within ${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"} to keep using StaffScout.`
        : a.ok ? "Your payment didn’t go through. Update your card to keep your plan."
        : "Your payment didn’t go through, so StaffScout is paused. Update your card to carry on. Your venues and progress are kept.";
    } else if (org.endsAt) {
      state = "ending"; badge = "Ending"; main = { label: "Keep my plan", to: "portal" };
      detail = `You’ve cancelled. StaffScout keeps working until ${dateWords(org.endsAt)}, and you won’t be charged again. Changed your mind? Choose “Keep my plan”, open your plan and press “Reactivate plan”.`;
    } else if (next) {
      state = "moving"; badge = `Moving to ${PLAN_NAMES[next]}`; main = { label: `Stay on ${PLAN_NAMES[plan]}`, to: "plan", field: ["plan", plan] };
      detail = `You move to ${PLAN_NAMES[next]}, £${PLANS[next].price} a month, ${org.periodEnd ? `on ${dateWords(org.periodEnd)}` : "at your next payment"}.`;
    } else {
      state = "active"; badge = org.subStatus === "trialing" ? "Trial" : "Active";
      detail = !org.periodEnd ? "Renews every month." : `${org.subStatus === "trialing" ? "Your first payment is" : "Your next payment is"} on ${dateWords(org.periodEnd)}.`;
    }
  }

  const plans = (Object.keys(PLANS) as Plan[]).filter((p) => p === "starter" || sells(p) || (subscribed && plan === p)).map((p): PlanCard => {
    const { price, seats } = PLANS[p];
    const base = { plan: p, name: PLAN_NAMES[p], price, people: peopleWords(seats), current: subscribed && plan === p && title !== "Your plan" };
    if (base.current) return base;
    // Changing plan also needs the Stripe page that confirms it (see .env.example).
    if (!open || !priceOf(p) || (subscribed && !process.env.STRIPE_PORTAL_SWITCH_CONFIGURATION)) return { ...base, note: "Not open yet" };
    if (subscribed && !known) return { ...base, note: "Use Card and invoices, or contact us, to change plan" };
    if (state === "failed") return { ...base, note: "Update your card first" };
    if (state === "ending") return { ...base, note: "Choose “Keep my plan” first" };
    if (state === "moving") return { ...base, note: next === p && org.periodEnd ? `Starts on ${dateWords(org.periodEnd)}` : "Already changing" };
    if (people !== null && people > seats) {
      return { ...base, team: true, note: `You have ${people} people, counting invitations. Remove ${people - seats} to choose this plan.` };
    }
    const label = freeStart ? `Start free trial of ${PLAN_NAMES[p]}` : !subscribed ? `Choose ${PLAN_NAMES[p]}` : price > PLANS[plan].price ? `Upgrade to ${PLAN_NAMES[p]}` : `Move to ${PLAN_NAMES[p]}`;
    return { ...base, action: { label, to: subscribed ? "plan" : "checkout", field: ["plan", p] } };
  });

  const d = new Date(now);
  const meters: Meter[] = (Object.keys(LIMITS) as UsageKind[]).map((k) => ({ label: LIMITS[k].what[0].toUpperCase() + LIMITS[k].what.slice(1), used: used[k], limit: cap(k, org) }));
  if (people !== null) meters.push({ label: "People", used: people, limit: seatsOf(org) });

  return {
    state, title, badge, detail, main,
    price: subscribed && known ? PLANS[known].price : undefined,
    manage: org.stripeCustomerId ? { label: "Card and invoices", to: "portal" } : undefined,
    cancel: subscribed && !org.endsAt && org.stripeSubscriptionId ? { label: "Cancel plan", to: "portal", field: ["step", "cancel"] } : undefined,
    plans, meters, isAdmin,
    included: ["Every ranked venue, with the reason it’s listed", "Reminders, reports and your progress in one place",
      ...(Object.keys(LIMITS) as UsageKind[]).map((k) => `${cap(k, { subStatus: "active" }).toLocaleString("en-GB")} ${LIMITS[k].what} a month`)],
    resets: dateWords(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 12)),
  };
}
