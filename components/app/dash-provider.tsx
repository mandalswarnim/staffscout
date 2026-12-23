"use client";
import { VenueProvider } from "./venue-name.tsx";
import { useAuth } from "@clerk/nextjs";
import { useState, type ReactNode } from "react";
import { createDashStore, DashContext, dashKey } from "@/app/(app)/(shell)/dashboard/use-dash.ts";

export function DashProvider({ children }: { children: ReactNode }) {
  const { isLoaded, orgId, userId } = useAuth();
  const identity = isLoaded ? dashKey(orgId, userId) : null;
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
