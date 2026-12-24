// Who tries StaffScout, who uses it and who pays: `npm run usage`. Counts from our own tables only,
// for the founder. No message text, venue or member details, and nothing leaves this machine.
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL (it is read from .env.local).");
  process.exit(1);
}
const sql = neon(url);
const agencies = await sql`
  select o.name as agency, o.created_at::date::text as joined,
    case when o.sub_status in ('active', 'trialing', 'past_due', 'unpaid') then o.sub_status
      when o.trial_ends_at > now() then 'free trial' else 'ended' end as plan,
    coalesce(u.days, 0)::int as "days used", coalesce(u.recent, 0)::int as "last 7 days",
    coalesce(u.searches, 0)::int as searches, coalesce(u.drafts, 0)::int as drafts, coalesce(u.sent, 0)::int as sent,
    coalesce(l.replied, 0)::int as replied, coalesce(l.won, 0)::int as won
  from orgs o
  left join (select org_id, count(*) filter (where kind = 'visit') as days,
      count(*) filter (where kind = 'visit' and at > now() - interval '7 days') as recent,
      count(*) filter (where kind = 'search') as searches, count(*) filter (where kind = 'draft') as drafts,
      count(*) filter (where kind = 'sent') as sent
    from usage group by org_id) u on u.org_id = o.id
  left join (select org_id, count(*) filter (where data->>'status' in ('replied', 'meeting', 'won')) as replied,
      count(*) filter (where data->>'status' = 'won') as won from leads group by org_id) l on l.org_id = o.id
  where o.id <> 'demo' order by o.created_at`;
const [ai] = await sql`select coalesce(sum(usd), 0)::float8 as usd, count(*)::int as calls from llm_spend where at >= date_trunc('month', now())`;

console.table(agencies);
const n = (f: (a: Record<string, any>) => boolean) => agencies.filter(f).length;
console.log(
  `Joined ${agencies.length}, searched ${n((a) => a.searches > 0)}, wrote a message ${n((a) => a.drafts > 0)}, ` +
    `sent one ${n((a) => a.sent > 0)}, got a reply ${n((a) => a.replied > 0)}, paying ${n((a) => a.plan === "active")}`,
);
console.log(`AI this month: $${ai.usd.toFixed(2)} over ${ai.calls} calls`);
