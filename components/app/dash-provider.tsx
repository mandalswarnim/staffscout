"use client";
import { VenueProvider } from "./venue-name.tsx";
import { useAuth } from "@clerk/nextjs";
import { useState, type ReactNode } from "react";
import { createDashStore, DashContext, dashKey } from "@/app/(app)/(shell)/dashboard/use-dash.ts";

// The layout says who is signed in until Clerk has loaded, so the first request doesn't wait for it.
// After that Clerk decides: the layout doesn't re-run when a member switches agency.
export function DashProvider({ org, user, children }: { org: string; user: string; children: ReactNode }) {
  const { isLoaded, orgId, userId } = useAuth();
  const identity = isLoaded ? dashKey(orgId, userId) : dashKey(org, user);
  return <MemberDash key={identity} identity={identity}>{children}</MemberDash>;
}

function MemberDash({ identity, children }: { identity: string | null; children: ReactNode }) {
  const [store] = useState(() => createDashStore(identity));
  return (
    <DashContext value={store}>
      <VenueProvider>{children}</VenueProvider>
    </DashContext>
  );
}
