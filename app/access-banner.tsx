import type { Access } from "@/lib/billing.ts";

// Trial, payment problem or lapsed subscription: one line at the top of app pages.
export default function AccessBanner({ access }: { access: Access }) {
  if (access.state === "active") return null;
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  const text =
    access.state === "trial"
      ? `Free trial: ${days(access.daysLeft)} left.`
      : access.state === "grace"
        ? `Your last payment failed. StaffScout keeps working for ${days(access.daysLeft)} while you update your card.`
        : "Your trial or subscription has ended, so StaffScout won't reply until you subscribe. Your pipeline is kept.";
  return (
    <div className={`banner${access.ok ? "" : " banner--stop"}`} role="status">
      <span>{text}</span>
      <a href="/settings#billing" className="textlink">{access.state === "trial" ? "Choose a plan" : "Fix billing"}</a>
    </div>
  );
}
