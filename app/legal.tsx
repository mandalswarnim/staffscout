import TopBar from "./topbar.tsx";
import { COMPANY } from "@/lib/company.ts";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <TopBar current="home" />
      <main className="container page legal">
        <h1>{title}</h1>
        <p className="note">Last updated {COMPANY.updated}</p>
        {children}
      </main>
      <Footer />
    </>
  );
}

export function Footer({ children }: { children?: React.ReactNode } = {}) {
  const who = [COMPANY.legalName, COMPANY.number && `Company no. ${COMPANY.number}`, COMPANY.address].filter(Boolean).join(" · ");
  return (
    <footer className="foot">
      <div className="container">
        {children}
        <p>{who}</p>
        <p className="actions">
          <a href="/terms" className="textlink">Terms</a>
          <a href="/privacy" className="textlink">Privacy</a>
          {COMPANY.email && <a href={`mailto:${COMPANY.email}`} className="textlink">{COMPANY.email}</a>}
        </p>
      </div>
    </footer>
  );
}
