import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";

// Signed-out pages get a way in; signed-in pages get the agency switcher and account menu.
export default function TopBar({ current }: { current: "home" | "dashboard" | "settings" }) {
  const inApp = current !== "home";
  return (
    <header className="bar">
      <div className="container bar__in">
        <a href="/" className="wordmark" aria-label="StaffScout home">StaffScout</a>
        <nav className="bar__nav" aria-label="Main">
          <a href="/dashboard" className="navlink" aria-current={current === "dashboard" ? "page" : undefined}>Dashboard</a>
          {inApp ? (
            <a href="/settings" className="navlink" aria-current={current === "settings" ? "page" : undefined}>Settings</a>
          ) : (
            <a href="/#how" className="navlink">How it works</a>
          )}
        </nav>
        {inApp ? (
          <div className="bar__account">
            <OrganizationSwitcher hidePersonal afterSelectOrganizationUrl="/dashboard" afterCreateOrganizationUrl="/settings?welcome=1" />
            <UserButton />
          </div>
        ) : (
          <div className="bar__account">
            <a href="/sign-in" className="navlink">Sign in</a>
            <a href="/sign-up" className="btn btn--card">Start free trial</a>
          </div>
        )}
      </div>
    </header>
  );
}
