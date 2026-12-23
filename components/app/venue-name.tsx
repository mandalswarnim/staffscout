"use client";
import type { ReactNode } from "react";

type Surface = "today" | "venues-cards" | "venues-table" | "progress";
type Name = { id: string; children: ReactNode };

export function VenueName({ children }: Name & { surface: Surface }) {
  return children;
}

export function useOpenVenue(): (id: string, surface: Surface) => void {
  return () => {};
}

export function VenueTitle({ children }: Name) {
  return children;
}
