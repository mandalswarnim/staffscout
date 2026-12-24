# StaffScout

**Text it like a sharp BD manager.** StaffScout is an iMessage agent (built on [Linq](https://linqapp.com)) for small hospitality and security staffing agencies. It finds London venues hiring right now, ranks them by how badly they need staff, writes the outreach, and keeps the pipeline. It replaces Clay/Apollo, Instantly and a CRM for a 5-person agency.

Agencies sign up on the web (Clerk), get a 14-day free trial with no card, connect each team member's iMessage, and subscribe through Stripe.

Built at Merry Shipmas London (Linq Main + Nebius Power-Up).

## The 3-message flow
```
You:  hotels hiring chefs
Bot:  7 venues hiring chefs in London. Top picks:
      1. Riverside Grand Hotel (Southwark), score 89
         3 open roles (Sous Chef, Commis Chef, Room Attendant), posted in the last 48h
      ...
You:  pitch 1
Bot:  Draft for Riverside Grand Hotel: "Hi, I'm ... "
You:  sent
Bot:  Logged Riverside Grand Hotel as contacted.
```
Other commands: `email 1`, `call 1`, `edit 1 shorter`, `wrong 1` (the contact is wrong: research it again), `security in Shoreditch`, `more`, `pipeline`, `won 1`, `meeting 2`.

## How it works
- **Venue store, filled nightly** (`lib/nightly.ts`, one Vercel Cron job at 02:00 UTC, `/api/cron/nightly`). All sources are fetched at the same time, each skipped when its key is missing, then merged, researched and tidied in the same run (up to 5 minutes):
  - *Hiring:* job ads from Adzuna and Reed (last 14–30 days; Reed two pages per role). Recruiters, job boards, rival staffing or guarding firms, care, schools and other non-hospitality employers are filtered out, and so are agency ads for an unnamed "client". Event staffing firms ("Prime Event Staffing", or an ad saying "we are a leading event staffing company") are the exception: while they advertise for staff they are kept as **subcontract** leads, which an agency supplies like any venue. Reed often gives the workplace postcode, which places the venue exactly; when a group posts for one of its brands ("The Big Table" for "At Las Iguanas, ..."), the brand is the venue.
  - *New venues:* the food hygiene register (FSA, no key): premises awaiting their first inspection, usually just opened or about to. Companies House: hotel, hostel, restaurant, pub, nightclub (56301), conference and exhibition (82301/82302), arts and music venue (90040), stadium (93110) and other leisure companies from the last 60 days. A company that also lists a staffing (78xxx) or guarding (80xxx) code is skipped.
  - *Events:* Skiddle listings for the next 30 days, and Ticketmaster's (Discovery API, free key `TICKETMASTER_API_KEY`, skipped without one), so busy venues show up.
  - *Event places* (`collectOsmVenues`): London's conference and exhibition centres, event and private-hire (wedding) venues, theatres, music venues, nightclubs and stadiums from one OpenStreetMap query (Overpass, free, no key), with the address, website, phone and email mappers recorded. They are standing leads (signal kind `venue`, "Event venue"), ranked below venues hiring now. Run on Mondays (`OSM_VENUES=daily` every night, `off` never); one gone from the map for 45 days is dropped. Council Temporary Event Notices were considered, but no London borough publishes them as usable data.
  - Finds are matched across sources by normalised name and place (postcodes.io, free) and merged into one venue (`lib/venues.ts`). Stale signals are pruned nightly. A Companies House record alone becomes a lead only once research finds the venue's own premises (Google Maps), because a registered office may be an accountant's address.
- **Contact research, nightly** (`lib/enrich.ts`, `lib/contacts.ts`, rounds of 40 venues while the nightly run has time): the best-scored venues get their website (guessed from the name and checked over DNS-over-HTTPS, then from OpenStreetMap around the venue's own address (free Overpass API, no key, capped at `OSM_DAILY_LIMIT` a day, default 200, `OSM_LOOKUP=off` turns it off), which also gives a phone and sometimes an email; then from Google Maps when `GOOGLE_PLACES_API_KEY` is set, capped at `GOOGLE_PLACES_DAILY_LIMIT` a day, default 30, which also gives the exact address and phone; or found with Brave Search when `BRAVE_SEARCH_API_KEY` is set, capped at `BRAVE_DAILY_LIMIT` searches a day, default 30), then their own contact, careers, team and FAQ pages are read (also those listed in the site's sitemap but not linked from the page, such as a group site's /hotels/the-soho-hotel/contacts-faqs) for emails, phone, Instagram, the LinkedIn company page and named managers (`lib/people.ts`: HR and recruitment first, then General Manager and the people who run the venue). Names are read in any common layout ("General Manager: Maria Rossi", "Maria Rossi, General Manager", and a card or list reading "General Manager Alex Morgan E: alexmorgan@firmdale.com"), and each person gets the address that spells their name or sits right after it; role inboxes (jobs@, info@) are never given to a person. A site counts only if it names the venue and is in London. Its `robots.txt` is followed (`ROBOTS_TXT=off` turns that off for testing). Emails must be on the venue's own domain or its group's (soho@firmdale.com on firmdalehotels.com); the hiring inbox wins, then a named manager's own address, then the venue's own inbox, then the general one. Up to 5 usable addresses are kept (`contact.emails`), so the dashboard can show the GM, the hiring inbox and the venue inbox together. **Company directors are never offered** as the person to ask for, pitched or emailed: at a venue they are owners, not the person who books staff; with nobody named, agencies are told to ask for the General Manager. Pitches greet the GM by first name when the email goes to their own address. An address is dropped when its domain can't receive mail (no such domain, a "null MX", or neither mail servers nor an address, checked free over DNS-over-HTTPS; a failed lookup never drops one), and the next best on a working domain is used. Only UK phone numbers are kept. Companies House confirms the venue is a limited company (its directors are kept for that check only). Rechecked every 30 days, and again whenever `RESEARCH_VERSION` goes up. When a venue has only a job board's area, the address on its own site (schema.org data, or the London postcode its contact page repeats, with the street before it) is placed with postcodes.io and becomes its address. **The dashboard and the morning message only offer venues ready to work: an email, a UK phone number and the venue's own address** (`reachable` in `lib/venues.ts`; `LEAD_NEEDS=email` or `email,phone` lowers the bar). The dashboard says how many more are still being researched; a search lists ready venues first. Texting `wrong 2` sends that venue back to the front of tonight's research queue and clears the agency's saved contact for it.
- **Companies House check and rivals** (`lib/rivals.ts`, during contact research): the venue is matched to its company by the company number on its own website ("Registered in England No. 1234567", which UK companies must show), else the number a source gave, else an exact name match, and its SIC codes are read. A hospitality code (hotels, restaurants, bars, clubs, caterers, event and arts venues) scores +8 and shows as "Confirmed hospitality business". A staffing, recruitment (78xxx) or guarding (80xxx) code, or a website that reads like one ("we supply temporary staff", "manned guarding"), makes it a **rival**: never a lead, and its name is added to `optouts` (kind `rival`) so no source collects it again. Live search top-ups skip those names and unnamed-client ads too. `npm run rivals` lists rivals already in the store; `npm run rivals -- --apply` removes them.
- **Hunter (optional, free plan)** (`lib/hunter.ts`, end of the nightly run, `HUNTER_API_KEY`): for the best venues (score at least `HUNTER_MIN_SCORE`, default 60) with a website but still no email, at most once every 90 days per venue. A domain search gives addresses published under the venue's domain (used like one on its own site, unless Hunter marks it invalid). If there are none, a named manager's address is built from the domain's pattern, or the two commonest, and used only if Hunter's verifier says "valid"; an unverified guess is never stored or emailed. Each night reads what is left of the month's free allowance from Hunter's account endpoint (free) and spends only its share, so it lasts the month; the free plan has no card, so it can never charge. Such addresses carry `contact.via` and survive later research that finds none on the site. Research rounds stop 30s earlier when the key is set, so the prune keeps its minute.
- **Checked before a live send** (`verifyBeforeSend` in `lib/hunter.ts`, needs `HUNTER_API_KEY`): `email N` to a venue (not a test email) first asks Hunter's verifier about the address. "invalid" stops the send and retires the address like a hard bounce; a catch-all domain, an "unknown" answer, or no answer at all (no key, allowance used up, Hunter down) still sends. A check is kept on the lead and the venue (`contact.verified`, shared by every agency, kept through research while the address is unchanged) and reused for 90 days, so an address costs at most one verification a quarter. Addresses Hunter verified as guesses need no second check.
- **Lead quality report** (`npm run report`, `lib/report.ts`): what research gets per venue (named GM or hiring person and their email, any email, UK phone, own address, ready to work, rivals caught), for the store's best venues (`-- --store 50`, before = as stored, after = researched now) or a list (`-- --file scripts/report-venues.json`). Nothing is saved. The latest run is in `docs/lead-quality-report.md`.
- **Privacy objections:** `npm run optout -- venue "Cafe Joie"` or `npm run optout -- person "Maria Rossi"` deletes them from the venue store and stops them being collected again (table `optouts`). The Privacy page explains the directory, its sources and this route.
- **Bounces and complaints** (`lib/bounce.ts`, `POST /api/resend/webhook`, signed with `RESEND_WEBHOOK_SECRET`): every email is tagged with its agency and whether it was live. A hard bounce on a live email retires the address for every agency (`optouts`, kind `email`), takes it off every venue that has it and puts those venues first for the next night's research; `email N` refuses it from then on. A spam complaint adds the address to that agency's do-not-email list. Soft bounces and test emails change nothing.
- **PECR:** a live email to a venue not confirmed as a limited company carries a reminder that sole traders and partnerships need consent.
- **Search:** `lib/leads.ts` answers from the venue store (within 2km of a named area), and tops up from a live Adzuna search when it has fewer than 5 venues. The demo uses sample data only.
- **Scoring:** open roles, how many departments are short, freshness, newly opened, upcoming events, known contact, sector fit; chains score low.
- **Outreach:** a sub-70-word personal message from the OpenAI-compatible endpoint configured by `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` (`lib/llm.ts`), with a template fallback. The agency's name, sender, offer and proof point come from its profile in Settings.
- **Contacts and sending:** `pitch 1` looks for the venue's website, email and phone. `email 1` sends through Resend as "Sender at Agency" with replies going to the agency's inbox. Emails go to the venue; an agency needs its own inbox set in Settings first, for replies and opt-outs. Unticking "Send emails to venues" in Settings is test mode: every email goes to the agency's own inbox. Every email names the sender and offers an opt-out; `block someone@venue.com` adds an address to the agency's do-not-email list.
- **Linq:** `POST /api/linq/webhook` receives `message.received`, acks immediately, shows typing, and replies via `POST /v3/chats/{id}/messages`. Only handles linked to a member get a reply.

## Accounts, teams and billing
- **Agencies are Clerk Organizations.** Everyone in an agency shares one pipeline (each lead records who first worked it); each member keeps their own last search, so "pitch 1" means their own list. Admins edit the agency profile and billing; members can use everything else.
- **Connecting iMessage:** in Settings a member gets a one-time code (`LINK ABCD-EFGH`, valid 15 minutes) and texts it to the StaffScout number. The handle is stored only as an HMAC hash. Leaving the agency disconnects it.
- **Trial and plan:** every new agency gets 14 days free, no card. "Subscribe" opens Stripe Checkout for `STRIPE_PRICE_STARTER`, which must be exactly £29 a month; any trial days left carry over, so nothing is charged until the trial ends. New subscriptions are refused unless `SUBSCRIPTIONS_OPEN=true`. Invoices, card and cancelling live in the Stripe customer portal.
- **Access rule** (`lib/billing.ts`): active or trialing subscription, or inside the free trial, works. A failed payment keeps working for 7 days from the start of the failed billing period (period end for older records). Otherwise the dashboard shows a banner and iMessage replies with a billing link; the pipeline is kept.
- **Fair-use limits** (`lib/limits.ts`): searches and drafts per month, emails per day, per agency. Set with `LIMIT_*` env vars.
- **Public demo:** the landing page chat runs a separate `demo` org on sample data only (no Adzuna calls, contact lookups or email), with no AI and no database, so it works when either is down. The visitor's sample pipeline travels in a signed, one-hour `state` token (`lib/demo.ts`); messages are limited per IP in memory.

## Morning message and follow-ups
Every morning (`/api/cron/morning`, 07:00 UTC) each linked member gets one iMessage: up to 5 venues that are new since yesterday (first seen, or a fresh job ad) and not already in the pipeline, plus follow-ups due on leads they contacted: one nudge at 3 days and one at 7, stopping once the lead moves on. The list becomes their "pitch 1" list. Members text "morning off" / "morning on". It goes only to agencies with access, at most once a day (a failed send is retried by the next run). The member's Linq chat id (an opaque id, not a phone number) is saved when they link or text.

## Web and dashboard

The public site at `/` includes a sample chat. Signed-in visitors go to Today or `/onboarding` to choose an agency. Use `/?home` to revisit the site. Sign-in and sign-up live at `/sign-in` and `/sign-up`.

| Page | What members can do |
|---|---|
| `/dashboard` | Review today's best three, the 14-day trend and weekly progress. Link iMessage. |
| `/dashboard/venues` | Filter venues, use the map and open `/dashboard/lead/[id]` for contacts and signals. |
| `/dashboard/progress` | Move leads between stages in the shared pipeline. |
| `/dashboard/reports` | Review venue trends and team progress. |
| `/settings` and `/settings/team` | Manage iMessage, agency details, membership and billing according to role. |

Ask StaffScout opens chat in a sheet. Buttons run the same commands as texts, including limits, test mode and opt-outs. Maps use OpenStreetMap tiles by default. Configure `NEXT_PUBLIC_MAP_TILES` and `NEXT_PUBLIC_MAP_ATTRIBUTION` together when switching providers.

## Endpoints
| Route | Who | What |
|---|---|---|
| `POST /api/linq/webhook` | Linq (signed) | iMessage in, reply out |
| `POST /api/stripe/webhook` | Stripe (signed) | Subscription status |
| `POST /api/clerk/webhook` | Clerk (signed) | Agencies and members |
| `POST /api/resend/webhook` | Resend (signed) | Bounces and complaints |
| `GET /api/dashboard` | Member | Agency overview, pipeline and venue data |
| `POST /api/app/brain`, `GET /api/app/turns` | Member | Send a command or read the last 20 agency turns |
| `POST /api/app/act` | Member | Run an action or change a stage |
| `POST` or `DELETE /api/app/link` | Member | Request a code or disconnect iMessage |
| `POST /api/app/profile` | Admin | Update agency profile or signing names |
| `POST /api/billing/checkout`, `POST /api/billing/portal` | Admin | Start Checkout or manage a subscription |
| `GET /api/stats` | Public | Aggregate counts above configured thresholds. Empty, with no database call, unless `PUBLIC_STATS=on`; cached for a day |
| `POST /api/brain`, `GET /api/turns` | Public | Landing-page demo. Send back the `state` from the last reply for follow-ups. The old turns route returns an empty list. |
| `GET /api/cron/morning` | Vercel Cron (`CRON_SECRET`) | The morning iMessage and follow-ups |
| `GET /api/cron/nightly` | Vercel Cron (`CRON_SECRET`) | Nightly: every source, contact research, prune |
| `GET /api/cron/collect?source=…` | `CRON_SECRET` | One nightly step by hand: `adzuna`, `reed`, `fsa`, `companies-house`, `skiddle`, `ticketmaster`, `osm`, `enrich`, `prune` |
| `GET /api/health` | Public | Liveness: the app is up. Never touches the database |
| `GET /api/health/ready` | Public; details with `CRON_SECRET` | Readiness: the database answers. Cached, so monitors don't keep Neon awake |

## Development

Use Node 22.20 or compatible with native TypeScript stripping. This is a Next.js 16 App Router project with React 19 and strict TypeScript. Keep local `.ts` and `.tsx` extensions for Node tests. See [the UI guide](docs/REDESIGN_HANDOFF.md) and [the latest research sample](docs/lead-quality-report.md).

## Run
```bash
cp .env.example .env.local   # Clerk keys are required; use development Clerk keys with Organisations enabled
npm ci
npm run db:migrate           # once DATABASE_URL is set; without it, dev uses an in-memory store
npm run dev                  # http://localhost:3000
npm test
npx tsc --noEmit
npm run build
```

Use `db()` for application data. Keep the in-memory and Postgres implementations aligned and migrations repeatable. `LOCAL_PG_URL=postgres://user@127.0.0.1:5432/postgres npm run test:pg` runs the Postgres tests in a throwaway database on a local server, through a small stand-in for Neon that counts bytes sent (`tests/transfer.test.ts` fails if a dashboard load grows with the number of venues). `TEST_DATABASE_URL` still points them at a disposable Neon branch. Development memory is process-local. Sample data belongs to the demo. Force `OUTREACH_TEST_MODE=true` before testing with Resend.

## Configuration

[.env.example](.env.example) lists provider credentials, limits and optional settings. Check `COMPANY_*` before publishing. Public variables are bundled at build time. Keep `ALLOW_MEMORY_DB` unset on deployments. Trial agencies have a separate daily email cap of 20 by default. `LEAD_NEEDS` controls the minimum contact details for recommendations.

## Go-live setup
1. **Postgres:** add Neon from the Vercel marketplace (sets `DATABASE_URL`), then `npm run db:migrate`. Run it again after schema changes; it is idempotent.
2. **Clerk:** create the app, copy the keys, and enable **Organizations** (set the membership limit to 5 to match the plan). Add a webhook to `https://<app>/api/clerk/webhook` for `organization.created`, `organization.updated`, `organization.deleted`, `organizationMembership.created`, `organizationMembership.updated`, `organizationMembership.deleted` and `user.deleted`; put its secret in `CLERK_WEBHOOK_SIGNING_SECRET`.
3. **Stripe:** create a product "StaffScout" with a monthly GBP price and put the price id in `STRIPE_PRICE_STARTER`. Turn on the customer portal (allow card updates, invoices and cancellation). Add a webhook to `https://<app>/api/stripe/webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `invoice.payment_failed`; put its secret in `STRIPE_WEBHOOK_SECRET`. Set up Stripe Tax, then `STRIPE_AUTOMATIC_TAX=true`.
4. **Linq:** point a webhook subscription at the app:
   ```bash
   curl -X POST https://api.linqapp.com/api/partner/v3/webhook-subscriptions \
     -H "Authorization: Bearer $LINQ_API_KEY" -H "Content-Type: application/json" \
     -d '{"target_url":"https://<app>/api/linq/webhook?version=2026-02-03","subscribed_events":["message.received"]}'
   ```
   Put the returned `signing_secret` in `LINQ_WEBHOOK_SECRET`.
5. **Resend:** verify your sending domain and set `OUTREACH_FROM` to an address on it.
6. Set `HASH_SECRET` (long random string) and `APP_URL`.

7. Set `CRON_SECRET` for both schedules in `vercel.json`. Configure `LINQ_PHONE_NUMBER` and the provider keys in the example file. Subscribe Resend to `email.bounced` and `email.complained` at `/api/resend/webhook` and set `RESEND_WEBHOOK_SECRET`.
8. Vercel runs `npm run vercel-build` to migrate before building. Give previews their own database branch and test credentials. Check `/api/health/ready`, then verify sign-in, organisation selection and a test-mode draft and send before enabling live delivery.
