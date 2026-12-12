export default function TopBar({ current, sms }: { current: "home" | "dashboard"; sms: string }) {
  return (
    <header className="bar">
      <div className="container bar__in">
        <a href="/" className="wordmark" aria-label="StaffScout home">StaffScout</a>
        <nav className="bar__nav" aria-label="Main">
          <a href="/dashboard" className="navlink" aria-current={current === "dashboard" ? "page" : undefined}>Dashboard</a>
          <a href="/#how" className="navlink" aria-current={current === "home" ? "page" : undefined}>How it works</a>
        </nav>
        <a href={sms} className="btn btn--card">Text START</a>
      </div>
    </header>
  );
}
