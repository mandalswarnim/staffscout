import { db } from "@/lib/db.ts";
import { access } from "@/lib/billing.ts";
import { session, unauthorized } from "@/lib/session.ts";
import type { Lead } from "@/lib/types.ts";
export const dynamic = "force-dynamic";

// The signed-in member's last search plus the agency's shared pipeline.
// Contact details and people stay out of this payload; they are shown in the chat when asked for.
const view = ({ contact: _c, known: _k, people: _p, ...l }: Lead) => l;

export async function GET() {
  const me = await session();
  if (!me) return unauthorized();
  const [s, pipeline] = await Promise.all([db().getSearch(me.org.id, me.userId), db().pipeline(me.org.id)]);
  const byId = new Map(pipeline.map((l) => [l.id, l]));
  const selected = s.selected ? byId.get(s.selected) : undefined;
  const latest = selected?.draft ? selected : [...pipeline].reverse().find((l) => l.draft);
  return Response.json({
    access: access(me.org),
    venues: s.leads.map((l) => view({ ...l, status: byId.get(l.id)?.status ?? l.status })),
    pipeline: pipeline.map(view),
    draft: latest ? { company: latest.company, text: latest.draft, by: latest.draftedBy ?? "" } : null,
  });
}
