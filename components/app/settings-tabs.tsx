"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

const TABS = [
  { title: "General", href: "/settings" },
  { title: "Team", href: "/settings/team" },
  { title: "Billing", href: "/settings/billing" },
];

/** The three pages of Settings. Links, not a tab widget: each is its own page. */
export default function SettingsTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-1 border-b">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}
          className={cn("-mb-px flex h-11 items-center border-b-2 px-3 text-sm font-medium md:h-9",
            path === t.href ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {t.title}
        </Link>
      ))}
    </nav>
  );
}
