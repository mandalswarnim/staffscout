"use client";
import { createContext, Fragment, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { placeOf } from "./nav.ts";

// The header's breadcrumb. It is built from the address (Venues, Settings › Team); a page that
// knows a better name for itself, such as a venue's page, sets the last step with <PageCrumb>.

// The label is kept with the path it was set on, so it lapses by itself when the page changes.
type Named = { path: string; label: string } | null;
const Ctx = createContext<{ named: Named; setNamed: (n: Named) => void }>({ named: null, setNamed: () => {} });

export function CrumbProvider({ children }: { children: React.ReactNode }) {
  const [named, setNamed] = useState<Named>(null);
  return <Ctx.Provider value={{ named, setNamed }}>{children}</Ctx.Provider>;
}

/** Names the current page in the breadcrumb, for example a venue's name. Renders nothing. */
export function PageCrumb({ label }: { label: string }) {
  const { setNamed } = useContext(Ctx);
  const path = usePathname();
  useEffect(() => { setNamed({ path, label }); }, [path, label, setNamed]);
  return null;
}

const SUB: Record<string, string> = { "/settings/team": "Team", "/settings/billing": "Billing" };

export function Crumbs() {
  const path = usePathname();
  const { named } = useContext(Ctx);
  const label = named?.path === path ? named.label : null;
  const place = placeOf(path);
  if (!place) return null;
  const last = label ?? SUB[path] ?? (path.startsWith("/dashboard/lead") ? "Venue" : null);
  const steps = last ? [{ title: place.title, href: place.href }, { title: last }] : [{ title: place.title }];
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {steps.map((s, i) => (
          <Fragment key={i}>
            {i > 0 && <BreadcrumbSeparator className="max-sm:hidden" />}
            <BreadcrumbItem className={i < steps.length - 1 ? "max-sm:hidden" : "min-w-0"}>
              {"href" in s && s.href ? (
                <BreadcrumbLink asChild><Link href={s.href}>{s.title}</Link></BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="truncate font-medium">{s.title}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
