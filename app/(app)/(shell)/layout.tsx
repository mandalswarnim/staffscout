import { DashProvider } from "@/components/app/dash-provider.tsx";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import AppSidebar from "@/components/app/app-sidebar.tsx";
import AccessNotice from "@/components/app/access-notice.tsx";
import MobileTabs from "@/components/app/mobile-tabs.tsx";
import { AskButton, AskProvider } from "@/components/app/ask.tsx";
import { CrumbProvider, Crumbs } from "@/components/app/crumbs.tsx";
import { access, subscriptionsOpen } from "@/lib/billing.ts";
import { session } from "@/lib/session.ts";

// The frame of every signed-in page (Today, Venues, Progress, Reports, a venue, Settings), after
// the template's dashboard layout: a collapsible sidebar, a sticky header with the breadcrumb and
// "Ask StaffScout", a line when a card is needed or a payment failed, and on phones a tab bar along the bottom.
// It stays mounted while members move between pages; template.tsx fades each page in.

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const open = (await cookies()).get("sidebar_state")?.value !== "false";
  return (
    <AskProvider key={me.org.id + ":" + me.userId}>
      <CrumbProvider>
        <SidebarProvider defaultOpen={open}>
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow">
            Skip to content
          </a>
          <AppSidebar />
          <SidebarInset className="min-w-0">
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 backdrop-blur md:h-12">
              <div className="flex w-full min-w-0 items-center gap-2 px-2 md:px-4 lg:px-6">
                <SidebarTrigger className="size-11 md:-ml-1 md:size-7" aria-label="Show or hide the sidebar" />
                <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center" />
                <Crumbs />
                <AskButton className="ml-auto" />
              </div>
            </header>
            <AccessNotice access={access(me.org)} open={subscriptionsOpen(me.org)} />
            <main id="main" className="flex-1 px-4 pt-4 pb-24 md:px-6 md:pt-6 md:pb-10">
              <DashProvider org={me.org.id} user={me.userId}>{children}</DashProvider>
            </main>
          </SidebarInset>
          <MobileTabs />
        </SidebarProvider>
      </CrumbProvider>
    </AskProvider>
  );
}
