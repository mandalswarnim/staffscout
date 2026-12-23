"use client";
import { motion, useReducedMotion } from "motion/react";
import { BASE, EASE } from "./motion.ts";
import { startTransition, useOptimistic, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClerkLoaded, ClerkLoading, OrganizationSwitcher, UserButton, useOrganization, useUser } from "@clerk/nextjs";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { PLACES, SETTINGS, placeOf, type Place } from "./nav.ts";

// The app's sidebar, after the template's: wordmark, the four places, Settings at the bottom, then
// the agency and the member's account. On md screens and up it collapses to icons (the state is
// kept in the sidebar_state cookie); below md it opens as a sheet from the header button.

// Phones: every row is at least 44px tall.
const ROW = "pointer-coarse:h-11 max-md:h-11";

function NavItem({ place, active, target, select }: {
  place: Place;
  active: boolean;
  target?: string;
  select: (key: string) => void;
}) {
  const reduced = useReducedMotion();
  const { state } = useSidebar();
  const Icon = place.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={place.title} className={ROW + " relative isolate data-active:bg-transparent hover:bg-transparent hover:text-primary"}>
        <Link href={place.href} onNavigate={() => startTransition(() => select(place.key))} aria-current={active ? "page" : undefined}>
          {target === place.key && (
            <motion.span
              aria-hidden
              layoutId={reduced ? undefined : "sidebar-" + state}
              layoutDependency={target}
              transition={{ duration: BASE, ease: EASE }}
              className="pointer-events-none absolute inset-0 -z-10 rounded-md bg-sidebar-accent"
            />
          )}
          <Icon />
          <span>{place.title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function Account() {
  const { organization } = useOrganization();
  const { user } = useUser();
  return (
    <SidebarMenu>
      <SidebarMenuItem className="group-data-[collapsible=icon]:hidden">
        <ClerkLoaded>
          <OrganizationSwitcher
            hidePersonal
            afterSelectOrganizationUrl="/dashboard"
            afterCreateOrganizationUrl="/settings?welcome=1"
            appearance={{ elements: { rootBox: "w-full", organizationSwitcherTrigger: "w-full justify-between rounded-md px-2 py-2 min-h-11 md:min-h-9" } }}
          />
        </ClerkLoaded>
        <ClerkLoading>
          <Skeleton className="h-9 w-full" />
        </ClerkLoading>
      </SidebarMenuItem>
      <SidebarMenuItem className="flex items-center gap-2 px-1 py-1 group-data-[collapsible=icon]:px-0">
        <ClerkLoaded>
          <UserButton appearance={{ elements: { avatarBox: "size-8" } }} />
        </ClerkLoaded>
        <ClerkLoading>
          <Skeleton className="size-8 rounded-full" />
        </ClerkLoading>
        <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate font-medium">{user?.fullName || user?.firstName || "Your account"}</span>
          <span className="truncate text-xs text-muted-foreground">{organization?.name ?? "Your agency"}</span>
        </div>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export default function AppSidebar() {
  const path = usePathname();
  const here = placeOf(path);
  const [target, select] = useOptimistic(here?.key);
  const { setOpenMobile } = useSidebar();
  // On a phone the sidebar is a sheet: close it once a link has been followed.
  useEffect(() => { setOpenMobile(false); }, [path, setOpenMobile]);

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip="StaffScout" className={ROW}>
              <Link onNavigate={() => startTransition(() => select("today"))} href="/dashboard" aria-label="StaffScout, Today">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <img src="/brand/mark-mono.svg" alt="" width={18} height={14} className="size-4.5 object-contain brightness-0 invert" />
                </span>
                <span className="text-base font-semibold tracking-tight">StaffScout</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu aria-label="Main">
              {PLACES.map((p) => <NavItem target={target} select={select} key={p.key} place={p} active={here?.key === p.key} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <NavItem target={target} select={select} place={SETTINGS} active={here?.key === SETTINGS.key} />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <Account />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
