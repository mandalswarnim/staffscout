import { subscriptionsOpen } from "@/lib/billing.ts";

// The legal pages share the public site navigation. The dashboard has its own shell.
export default function TopBar() {
  return (
    <header className="bar">
      <div className="container bar__in">
        <a href="/" className="wordmark" aria-label="StaffScout home">StaffScout</a>
        <nav className="bar__nav" aria-label="Main">
          <a href="/dashboard" className="navlink">Dashboard</a>
          <a href="/#how" className="navlink">How it works</a>
        </nav>
        <div className="bar__account">
          <a href="/sign-in" className="navlink">Sign in</a>
          <a href="/sign-up" className="btn btn--card">{subscriptionsOpen() ? "Start free trial" : "Create account"}</a>
        </div>
      </div>
    </header>
  );
}
