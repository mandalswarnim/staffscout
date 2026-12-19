// Its styles now come from app/(app)/legacy.css (scoped under .legacy), loaded by the app root layout.
import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { Instrument_Sans, Schibsted_Grotesk } from "next/font/google";
import type { Access } from "@/lib/billing.ts";
import { AskButton, TrialLine } from "./shell-client.tsx";
import { IconProgress, IconSettings, IconToday, IconVenues } from "./icons.tsx";

// The frame of every signed-in page: the header with the four places to go, a slim line about the
// trial or billing, and on phones a bar of the same four places along the bottom.

// The app's two faces, self-hosted by Next: Schibsted Grotesk for headings, Instrument Sans for everything else.
const display = Schibsted_Grotesk({ subsets: ["latin"], weight: ["700"], variable: "--face-display", display: "swap" });
const body = Instrument_Sans({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--face-body", display: "swap" });

// Clerk's menus in the app's type, never under 16px.
const CLERK = { variables: { fontFamily: "inherit", fontSize: "1rem" } };

export type Place = "today" | "venues" | "progress" | "settings";
const PLACES = [
  ["today", "Today", "/dashboard", IconToday],
  ["venues", "Venues", "/dashboard/venues", IconVenues],
  ["progress", "Progress", "/dashboard/progress", IconProgress],
  ["settings", "Settings", "/settings", IconSettings],
] as const;

function AccessLine({ access }: { access: Access }) {
  if (access.state === "active") return null;
  if (access.state === "trial") return <TrialLine days={access.daysLeft} />;
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  return (
    <div className="trial trial--stop" role="status">
      <div className="wrap trial__in">
        <p>
          {access.state === "grace"
            ? `Your last payment didn't go through. StaffScout keeps working for ${days(access.daysLeft)} while you update your card.`
            : "Your trial has ended, so StaffScout is paused. Your venues and progress are kept."}{" "}
          <a href="/settings#billing" className="link">{access.state === "grace" ? "Update your card" : "Choose a plan"}</a>
        </p>
      </div>
    </div>
  );
}

export default function Shell({ current, access, children }: { current?: Place; access?: Access; children: React.ReactNode }) {
  return (
    <div className={`legacy app ${display.variable} ${body.variable}`}>
      <a href="#main" className="skip">Skip to content</a>
      <header className="appbar">
        <div className="wrap appbar__in">
          <a href="/dashboard" className="appbar__mark" aria-label="StaffScout, today"><img className="appbar__logo" src="/brand/mark.svg" alt="" width={30} height={22} />StaffScout</a>
          <nav className="appnav" aria-label="Main">
            {PLACES.map(([key, label, href]) => (
              <a key={key} href={href} className="appnav__link" aria-current={current === key ? "page" : undefined}>{label}</a>
            ))}
          </nav>
          <div className="appbar__end">
            <AskButton />
            <span className="appbar__org"><OrganizationSwitcher hidePersonal afterSelectOrganizationUrl="/dashboard" afterCreateOrganizationUrl="/settings?welcome=1" appearance={CLERK} /></span>
            <UserButton appearance={CLERK} />
          </div>
        </div>
      </header>
      {access && <AccessLine access={access} />}
      <main id="main" className="appmain">{children}</main>
      <nav className="tabbar" aria-label="Main">
        {PLACES.map(([key, label, href, Icon]) => (
          <a key={key} href={href} className="tabbar__link" aria-current={current === key ? "page" : undefined}>
            <Icon /> <span>{label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
