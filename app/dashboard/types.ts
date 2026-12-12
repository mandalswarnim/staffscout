import type { Lead } from "@/lib/types.ts";
export type VenueRow = Omit<Lead, "contact">;
export type Draft = { company: string; text: string; by: string } | null;
export type DashData = { venues: VenueRow[]; pipeline: VenueRow[]; draft: Draft };
