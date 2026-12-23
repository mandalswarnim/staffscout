"use client";
import { startTransition, useOptimistic } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BASE, EASE } from "./motion.ts";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { cn } from "cn";
import { useAsk } from "./ask.tsx";
import { PLACES, placeOf } from "./nav.ts";

// Phones only (below md): Today, Venues, Progress and Ask along the bottom, 56px tall, clear of
// the home indicator. Reports and Settings are in the sidebar sheet from the header.

const TAB = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium motion-safe:transition-colors";

export default function MobileTabs() {
  const here = placeOf(usePathname());
  const [target, select] = useOptimistic(here?.key);
  const reduced = useReducedMotion();
  const { open } = useAsk();
  return (
    <motion.nav layoutRoot aria-label="Main" className="app-tabs fixed inset-x-0 bottom-0 z-40 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {PLACES.filter((p) => p.tab).map((p) => {
        const Icon = p.icon;
        const on = here?.key === p.key;
        return (
          <Link key={p.key} href={p.href} onNavigate={() => startTransition(() => select(p.key))} aria-current={on ? "page" : undefined} className={cn(TAB, on ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
            <span className="relative isolate">
              {target === p.key && (
                <motion.span
                  aria-hidden
                  layoutId={reduced ? undefined : "tab-pill"}
                  layoutDependency={target}
                  transition={{ duration: BASE, ease: EASE }}
                  className="pointer-events-none absolute -inset-x-3 -inset-y-0.5 -z-10 rounded-full bg-primary/10"
                />
              )}
              <Icon className="size-5" aria-hidden="true" />
            </span>
            {p.title}
          </Link>
        );
      })}
      <button type="button" onClick={open} aria-haspopup="dialog" className={cn(TAB, "text-muted-foreground hover:text-foreground")}>
        <MessageCircle className="size-5" aria-hidden="true" />
        Ask
      </button>
    </motion.nav>
  );
}
