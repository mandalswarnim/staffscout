import { BarChart3, Building2, KanbanSquare, type LucideIcon, Settings, Sun } from "lucide-react";

// The places in the signed-in app, in sidebar order. Settings sits apart at the bottom of the
// sidebar; the phone tab bar shows Today, Venues, Progress and Ask.
export type Place = { key: string; title: string; href: string; icon: LucideIcon; tab?: boolean };

export const PLACES: Place[] = [
  { key: "today", title: "Today", href: "/dashboard", icon: Sun, tab: true },
  { key: "venues", title: "Venues", href: "/dashboard/venues", icon: Building2, tab: true },
  { key: "progress", title: "Progress", href: "/dashboard/progress", icon: KanbanSquare, tab: true },
  { key: "reports", title: "Reports", href: "/dashboard/reports", icon: BarChart3 },
];
export const SETTINGS: Place = { key: "settings", title: "Settings", href: "/settings", icon: Settings };

/** The place a path belongs to: a venue's page counts as Venues, Team as Settings. */
export function placeOf(path: string): Place | undefined {
  if (path.startsWith("/settings")) return SETTINGS;
  if (path.startsWith("/dashboard/lead")) return PLACES[1];
  return [...PLACES].reverse().find((p) => path === p.href || path.startsWith(`${p.href}/`));
}
