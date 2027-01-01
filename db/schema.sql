-- StaffScout schema. Safe to run more than once: `npm run db:migrate`.
-- One row in orgs per agency (a Clerk organization). Everything else hangs off org_id
-- and is deleted with it.

create table if not exists orgs (
  id text primary key,                         -- Clerk organization id, or 'demo'
  name text not null default '',               -- agency name used in pitches
  sender_name text not null default '',
  pitch text not null default '',              -- one line: what the agency supplies
  proof text not null default '',              -- optional proof point added to every pitch
  reply_to text not null default '',           -- how to reach the agency; venues reply to the member's own email
  outreach_live boolean not null default true, -- unused since StaffScout stopped sending email; kept so the previous version still runs after a rollback
  trial_ends_at timestamptz not null default now() + interval '14 days',
  stripe_customer_id text unique,
  stripe_subscription_id text,
  sub_status text,                             -- Stripe subscription status
  period_end timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists members (
  user_id text not null,                       -- Clerk user id
  org_id text not null references orgs(id) on delete cascade,
  role text not null default 'org:member',
  handle_hash text unique,                     -- unused since iMessage was dropped; kept for rollback
  primary key (user_id, org_id)
);
-- Start of the current billing period: a failed renewal's grace week counts from here.
alter table orgs add column if not exists period_start timestamptz;
-- The Stripe price they pay, which decides the plan (lib/plans.ts). Filled by the webhook and nightly.
alter table orgs add column if not exists price_id text;
-- When a cancelled subscription stops, and the price a booked move to a cheaper plan changes to.
alter table orgs add column if not exists ends_at timestamptz;
alter table orgs add column if not exists next_price_id text;
-- No longer used since iMessage was retired: handle_hash, chat_id, morning, link_codes, outreach_live
-- and processed_events.pending. Kept so the previous release still runs if we have to go back to it.
alter table members add column if not exists chat_id text;
alter table members add column if not exists morning boolean not null default true;

create table if not exists link_codes (
  code text primary key,
  user_id text not null,
  org_id text not null references orgs(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists leads (
  org_id text not null references orgs(id) on delete cascade,
  id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, id)
);

create table if not exists searches (
  org_id text not null references orgs(id) on delete cascade,
  user_id text not null,
  leads jsonb not null default '[]',
  selected text,
  primary key (org_id, user_id)
);
-- Quick replies last offered, a send waiting for "yes" and the last change to undo (lib/chat).
alter table searches add column if not exists state jsonb not null default '{}';

create table if not exists turns (
  id bigserial primary key,
  org_id text not null references orgs(id) on delete cascade,
  user_id text not null,
  role text not null,
  text text not null,
  at timestamptz not null default now()
);
create index if not exists turns_org on turns (org_id, id desc);

create table if not exists usage (
  org_id text not null references orgs(id) on delete cascade,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists usage_org_kind_at on usage (org_id, kind, at);

create table if not exists suppressions (
  org_id text not null references orgs(id) on delete cascade,
  email text not null,
  primary key (org_id, email)
);

-- Webhook event ids (Linq, Stripe, Clerk) already handled, so retries do nothing twice.
-- Every LLM call's tokens and cost (lib/chat/budget.ts): over the monthly budget, chat is commands only.
create table if not exists llm_spend (
  at timestamptz not null default now(),
  model text not null,
  tokens_in int not null,
  tokens_out int not null,
  usd double precision not null
);
create index if not exists llm_spend_at on llm_spend (at);
create index if not exists turns_org_user on turns (org_id, user_id, id desc);

create table if not exists processed_events (
  id text primary key,
  at timestamptz not null default now()
);

-- Null for completed events. Pending Linq replies contain only redacted text.
alter table processed_events add column if not exists pending jsonb;

-- Venue store, filled nightly by /api/cron/collect from job boards, the food hygiene register,
-- Companies House and event listings. Public business data shared by every agency, so no org_id;
-- an agency's own copy of a venue lives in leads once they pitch it.
-- A tile advances only after a complete fetch and merge. At most 36 rows.
create table if not exists osm_schedule (
  tile integer primary key check (tile >= 0 and tile < 36),
  due integer not null,
  failures integer not null default 0
);

create table if not exists venues (
  id text primary key,
  name_key text not null,                      -- normalised name, to match the same venue across sources
  lat double precision,
  lon double precision,
  score int not null default 0,                -- as of the last save, for ordering
  data jsonb not null,                         -- the Venue: place, signals, contact, people
  updated_at timestamptz not null default now()
);
create index if not exists venues_name_key on venues (name_key);
create index if not exists venues_place on venues (lat, lon);
-- Worked out by the app on every save (factsOf in lib/venues.ts), so the dashboard counts and lists
-- in the database instead of downloading every venue. A row is out of date, and is worked out again,
-- when facts_key is not the app's current one or facts_at is older than updated_at.
alter table venues add column if not exists facts_key text;
alter table venues add column if not exists facts_at timestamptz;
alter table venues add column if not exists is_lead boolean not null default false;
alter table venues add column if not exists is_ready boolean not null default false;
alter table venues add column if not exists roles text[] not null default '{}';
alter table venues add column if not exists signal_kind text;
alter table venues add column if not exists ready_until timestamptz;
alter table venues add column if not exists research_source text;
alter table venues add column if not exists prune_at timestamptz;
create index if not exists venues_prune_at on venues(prune_at);
alter table venues add column if not exists signal_at timestamptz;
alter table venues add column if not exists first_seen timestamptz;
alter table venues add column if not exists london_km double precision;
create index if not exists venues_ready on venues (score desc, id) where is_ready;

-- Venues and people who asked not to be collected (privacy objections). kind: 'venue' (a name_key)
-- or 'person' (a lower-cased full name). The collector and the nightly research skip them.
create table if not exists optouts (
  kind text not null,
  value text not null,
  at timestamptz not null default now(),
  primary key (kind, value)
);

-- Not the trial a new agency gets: the app sets trial_ends_at to now, and the 14 days (lib/plans.ts) start in
-- Stripe when they add a card. Kept for a rollback. Trials already running keep their end date.
-- Changing a default leaves existing rows alone.
alter table orgs alter column trial_ends_at set default now() + interval '14 days';

-- True for every new agency: the trial starts when they add a card (lib/stripe.ts). False for agencies that
-- joined when a trial needed no card. They need one now too, whatever this says (lib/billing.ts).
alter table orgs add column if not exists card_first boolean not null default false;
-- The person or card had already had a free trial, so theirs was cancelled before any charge.
alter table orgs add column if not exists trial_refused boolean not null default false;

-- The public demo on the landing page. It never expires and only ever sees sample data.
insert into orgs (id, name, sender_name, pitch, trial_ends_at)
values ('demo', 'Demo Staffing', 'Sam', 'London hospitality and security staffing', 'infinity')
on conflict (id) do nothing;

-- Only hashed demo identifiers, never raw addresses or chat transcripts.
alter table usage add column if not exists demo_client text;
create table if not exists demo_sessions (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- Lock first, then take a fresh READ COMMITTED snapshot for the count.
-- Existing usage rows still count after rollout or a plan change.
create or replace function reserve_usage(agency text, activity text, period_start timestamptz,
  ceiling_count int, client_key text default null) returns boolean language plpgsql volatile as $$
begin
  perform 1 from orgs where id = agency for no key update;
  if not found or ceiling_count <= 0 then return false; end if;
  if (select count(*) from usage where org_id = agency and kind = activity and at >= period_start)
      >= ceiling_count then return false; end if;
  if client_key is not null and (select count(*) from usage where org_id = agency and kind = activity
      and demo_client = client_key and at >= now() - interval '1 minute') >= 10 then return false; end if;
  insert into usage (org_id, kind, demo_client) values (agency, activity, client_key);
  return true;
end;
$$;

-- Reminders a member switched on (lib/notify): one row per phone or browser, and the daily email.
-- Both go with the membership.
create table if not exists push_subs (
  id text primary key,                         -- hash of the endpoint
  user_id text not null,
  org_id text not null,
  sub jsonb not null,                          -- the browser's push address and keys
  created_at timestamptz not null default now(),
  foreign key (user_id, org_id) references members(user_id, org_id) on delete cascade
);
create index if not exists push_subs_member on push_subs (user_id, org_id);
alter table members add column if not exists daily_email boolean not null default false;
