import type { Lead } from "@/lib/types.ts";
import type { Pt } from "@/lib/tiles.ts";

// Plain helpers shared by server and client components.
export const SECTOR: Record<Lead["sector"], string> = { hotel: "Hotel", restaurant: "Restaurant", events: "Events", security: "Security", other: "Venue" };
export const directions = (p: Pt) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export function kms(d?: number) {
  if (d == null) return "";
  return d < 1 ? `${Math.round(d * 1000)} m away` : `${d.toFixed(1)} km away`;
}
