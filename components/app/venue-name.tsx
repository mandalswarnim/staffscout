"use client";
import { createContext, useContext, useState, ViewTransition, type ReactNode } from "react";

type Surface = "today" | "venues-cards" | "venues-table" | "progress";
type Name = { id: string; children: ReactNode };
type Origin = { id: string; surface: Surface };
type Open = (id: string, surface: Surface) => void;

const Selected = createContext<Origin | null>(null);
const OpenVenue = createContext<Open>(() => {});

export function VenueProvider({ children }: { children: ReactNode }) {
  const [origin, setOrigin] = useState<Origin | null>(null);
  return (
    <OpenVenue value={(id, surface) => setOrigin({ id, surface })}>
      <Selected value={origin}>{children}</Selected>
    </OpenVenue>
  );
}

export function useOpenVenue(): Open {
  return useContext(OpenVenue);
}

// Only the chosen surface participates. The phone and desktop lists coexist.
export function VenueName({ id, surface, children }: Name & { surface: Surface }) {
  const origin = useContext(Selected);
  if (origin?.id !== id || origin.surface !== surface) return children;
  return <SharedName>{children}</SharedName>;
}

export function VenueTitle({ id, children }: Name) {
  const origin = useContext(Selected);
  if (origin?.id !== id) return children;
  return <SharedName>{children}</SharedName>;
}

function SharedName({ children }: { children: ReactNode }) {
  return (
    <ViewTransition name="selected-venue" default="none" share="venue-name">
      <span className="inline-block max-w-full align-baseline">{children}</span>
    </ViewTransition>
  );
}
