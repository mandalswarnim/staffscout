import { loadUser } from "@/lib/store.ts";
import { hashWebUser } from "@/lib/privacy.ts";
import type { Lead } from "@/lib/types.ts";
export const dynamic = "force-dynamic";

// Read-only view of the web tester's state for /dashboard. Venue contact details are left out.
const view = ({ contact: _c, ...l }: Lead) => l;

export async function GET() {
  const s = await loadUser(hashWebUser("web-demo"));
  const pipeline = Object.values(s.pipeline);
  const selected = s.selected ? s.pipeline[s.selected] ?? s.lastSearch.find((l) => l.id === s.selected) : undefined;
  const latest = selected?.draft ? selected : pipeline.find((l) => l.draft);
  return Response.json({
    venues: s.lastSearch.map((l) => view({ ...l, status: s.pipeline[l.id]?.status ?? l.status })),
    pipeline: pipeline.map(view),
    draft: latest ? { company: latest.company, text: latest.draft, by: latest.draftedBy ?? "" } : null,
  });
}
