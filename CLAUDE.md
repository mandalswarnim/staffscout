# StaffScout

An iMessage BD agent for small London hospitality and security staffing agencies, sold as a monthly subscription. Agencies sign up on the web, connect each member's iMessage, and text commands like "hotels hiring chefs", "pitch 1", "email 1", "pipeline". `README.md` has the product, endpoints and go-live setup; `docs/CLAUDE_CODE_PROMPT.md` is the original hackathon brief and is out of date.

## Commands
```bash
npm run dev          # http://localhost:3000 (needs Clerk keys in .env.local)
npm test             # node:test with --experimental-strip-types; no build step, no DB needed
npx tsc --noEmit     # type-check (run with tests before every commit)
npm run build        # production build
npm run db:migrate   # apply db/schema.sql to DATABASE_URL (idempotent)
npm run collect -- fsa   # run one nightly source by hand (adzuna|reed|fsa|companies-house|skiddle|enrich|prune|all); in-memory without DATABASE_URL
TEST_DATABASE_URL=... npm test   # also runs tests/postgres.test.ts against a real (non-prod) Neon branch
```

## Architecture
- Next.js 15 App Router, React 19, TypeScript strict. `middleware.ts` (not `proxy.ts`: that is Next 16).
- **Tenancy:** an agency is a Clerk Organization (`org_...`). The pipeline (`leads`) is shared per org; the last search (`searches`) is per member. Every query is scoped by `org_id`. The landing-page demo is its own org, `demo`, with sample data only.
- **`lib/brain.ts`:** `handle(ctx, text)` is the whole agent: one text in, one reply out, under 15s. `ctx = { org, userId, demo? }`. Used by the Linq webhook, the dashboard chat (`/api/app/brain`) and the demo (`/api/brain`).
- **`lib/db.ts`:** the only data access. `db()` returns Postgres (Neon HTTP driver) when `DATABASE_URL` is set, otherwise an in-memory store (dev and tests). Production throws without `DATABASE_URL`. Schema in `db/schema.sql`; add columns there with `if not exists` so migration stays idempotent. Keep `memoryDb` and `postgresDb` behaviour identical; `tests/postgres.test.ts` checks the Postgres side.
- **Venue store** (`lib/collect.ts`, `lib/sources.ts`, `lib/venues.ts`, `lib/leads.ts`): one nightly Vercel Cron (`/api/cron/nightly`, `lib/nightly.ts`, guarded by `CRON_SECRET`; `/api/cron/collect?source=…` runs one step by hand) fetches every source at once and collects venues from job boards, the food hygiene register, Companies House and Skiddle into `venues`, merged by name and place. This table is public business data shared by all agencies: the one deliberate exception to org scoping. A nightly `enrich` step (`lib/enrich.ts`) researches the best venues' contacts and named managers ahead of time. Searches read the store first and fall back to a live Adzuna search. Add a source as a pure parser plus a fetcher that returns null without its key; test parsers on fixtures.
- **`lib/session.ts`:** `session()` gives `{ userId, org, isAdmin }` for signed-in routes and lazily creates the org/member rows (so a lost Clerk webhook never locks anyone out). Return `unauthorized()` when it is null.
- **`lib/billing.ts`:** `access(org)` is the single rule for who may use the app (active/trialing sub, 14-day trial, 7-day grace after a failed payment). Check it in every entry point that runs the agent.
- **`lib/stripe.ts`:** Checkout (keeps remaining trial days), customer portal, `syncSubscription`. Stripe is the source of truth; the webhook copies status onto `orgs`.
- **`lib/limits.ts`:** per-agency fair-use caps via `use(orgId, kind)`. Demo traffic is exempt; it has its own daily cap.
- **iMessage linking:** members text `LINK ABCD-EFGH` (code from Settings) to the shared Linq number. Unlinked senders get no reply. Handles are stored only as `hashUser()` HMACs.
- **Morning message** (`lib/morning.ts`, `/api/cron/morning`): new venues plus follow-ups due (`lib/followup.ts`: 3 and 7 days after `markStatus(lead, "contacted")`; always change status through `markStatus`). Sent to the Linq `chat_id` saved on the member (opaque, not a handle), once a day via `firstTime`, only with `access()`. "morning off/on" in the brain.
- **Webhooks** (`/api/linq/webhook`, `/api/stripe/webhook`, `/api/clerk/webhook`) verify signatures and dedupe with `db().firstTime(id)`; on a failed handler call `db().forget(id)` so the retry runs.

## Conventions
- Import local files with the `.ts`/`.tsx` extension (`./db.ts`, `@/lib/db.ts`); the test runner needs it.
- Agency-specific text (name, sender, pitch, proof, reply-to) comes from the org profile, never env vars.
- Privacy: a privacy objection is `npm run optout -- venue "Name"` (or `person "Full Name"`); the collector and nightly research must keep honouring `optouts`, and `app/privacy/page.tsx` must match what the venue store collects. Never store or log raw phone numbers or iMessage handles; `redact()` text before storing turns; `/api/dashboard` (built in `lib/dashboard.ts`) shows venue contacts and people only to signed-in members whose agency passes `access()`.
- Outreach: test mode (email to the agency's own inbox) unless the org switched live outreach on. Keep the opt-out line in `emailFor` and the suppression check before live sends (UK PECR).
- Dashboard: phone first (`app/dashboard/`): Leads, Map, Pipeline and Chat tabs (a bottom bar on phones), lead cards with one-tap buttons that call `/api/app/act` (`lib/act.ts`, which runs the same agent command as a text), and a lead page at `/dashboard/lead/[id]`. Maps are SVG over map tiles (`lib/tiles.ts`), no map library.
- Styles: Hallmark Coral theme in `app/tokens.css`, `app/base.css`, `app/globals.css`. No inline styles; reuse existing classes and tokens. A visual redesign is planned separately, so keep UI changes functional and minimal unless asked.
- UI and reply copy: plain, short, British English, no jargon.
- Tests go in `tests/*.test.ts`; use `tests/helpers.ts` `ctx()` to get a member of an in-memory agency. Add a test for any change to access, billing, tenancy or outreach rules.

## Deployment
- Vercel project `staffscout`. Production domain `staffscout.swarnimmandal.me` (DNS on Vercel), plus `staffscout.vercel.app`.
- Vercel runs the `vercel-build` script: migrate, then build. A production build without `DATABASE_URL` fails on purpose, leaving the previous deployment live.
- Preview deployments get their own Neon branch (a copy of the production database), created by the Vercel Neon integration ("Create database branch for deployment: Preview"), so a preview build's migration never touches production. Production uses the main branch.
- Clerk app `app_3NRG28DOLeATbUZhGHh7aXPB7Bx`: development instance for local and Preview, production instance on the subdomain. Sign-in: email + password (min 8), Google, LinkedIn; Apple is off on purpose. Change Clerk settings with `npx -y clerk@latest config patch --instance <dev|prod> --dry-run` first, and keep dev and prod in step.
- Never print or commit secrets. Move keys between Clerk/Stripe and Vercel by piping (`... --print | vercel env add NAME production`), not by echoing them. Don't read `.env.local`; list names with `cut -d= -f1`.
- Commit or push only when asked. Untracked `Brand/`, `.DS_Store` and `.hallmark/salt` are not part of the app; leave them out of commits.
