import { publicStats } from "@/lib/stats.ts";

export const dynamic = "force-dynamic";

// Aggregate counters for the landing page. Counts only, no tenant data; cached for a day.
export async function GET() {
  return Response.json(
    { stats: await publicStats() },
    { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400" } },
  );
}
