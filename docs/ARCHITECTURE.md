# Architecture

One Next.js app on Vercel, one Postgres database on Neon, and two scheduled jobs. No queues, no servers to look after.

```
Browser ──> Next.js on Vercel ──> Neon Postgres
              │  │  │
              │  │  └─ Nebius (AI: understands chat, writes drafts)
              │  └──── Stripe (billing), Clerk (sign-in and agencies)
              └─────── Browser push services, Resend (reminders to members only)

02:00 UTC        nightly job: collect venues, research contacts, tidy up, check subscriptions
07:00 UTC Mon-Fri  reminders to members who asked for them
```

## Rules that hold everywhere

- **Agencies are separate.** An agency is a Clerk Organization. Every query on agency data is scoped by `org_id` in `lib/db.ts`, the only file that touches the database.
- **Venues are shared.** `venues` holds public business information and is the one table without an `org_id`. An agency's own copy lives in `leads`.
- **StaffScout never emails venues.** `lib/compose.ts` builds a link that opens the member's own email. The only code that sends email is `lib/notify/email.ts`, to the member's own address.
- **One access rule.** `access(org)` in `lib/billing.ts`: a Stripe subscription (including its free trial, which needs a card), or within 7 days of a failed payment. Nothing else lets anyone in, whatever `SUBSCRIPTIONS_OPEN` says. Every page and route that shows or does anything checks it. Without it, dashboard pages go to Billing and the routes return 402. The public demo is separate.
- **Plans live in one file,** `lib/plans.ts`: price, people and trial length. The Stripe price an agency pays decides its plan. Earlier subscribers keep theirs.
- **Sources need permission.** `lib/licensed.ts` hides, and stops collecting, any commercial source not named in `LICENSED_SOURCES`. Public registers, OpenStreetMap and venues' own websites are always on.
- **The database works out the totals,** so the app never downloads the whole venue list to draw a page. `tests/transfer.test.ts` fails if that changes.

## Where things are

| Area | Files |
|---|---|
| Chat and commands | `lib/chat/` (contract in `types.ts`), `lib/brain.ts`, `lib/converse.ts` |
| Buttons on the dashboard | `lib/act.ts`, which runs the same commands |
| Why write now | `lib/reason.ts`: the reason, how firmly it can be said, and the proof shown to the member |
| Drafts | `lib/pitch.ts`. First messages and follow-ups are written from the reason, without the AI; the AI only rewords a draft when asked. Why: `docs/MESSAGES_THAT_GET_REPLIES.md` |
| Marked as sent, follow-ups | `lib/sent.ts`, `lib/followup.ts`, `lib/donotemail.ts` |
| Replies | `lib/replies.ts` (outcomes and counts), `lib/read-reply.ts` (reads a pasted reply), `reply-sheet.tsx` |
| Venue collection | `lib/nightly.ts`, `lib/collect.ts`, `lib/sources.ts`, `lib/venues.ts` |
| Contact research | `lib/enrich.ts`, `lib/contacts.ts`, `lib/people.ts`, `lib/rivals.ts`, `lib/hunter.ts` |
| Billing and people | `lib/stripe.ts`, `lib/billing-view.ts` (what the Billing page shows), `lib/plans.ts`, `lib/seats.ts`, `lib/new-agency.ts` |
| Reminders | `lib/notify/`; `public/sw.js`; `app/manifest.ts` |
| Limits and AI budget | `lib/limits.ts`, `lib/ratelimit.ts`, `lib/chat/budget.ts` |
| Public site and demo | `app/(site)/`, `app/_landing/`, `lib/demo.ts` (sample data, no AI, no database) |

## Where venues come from

| Source | Tells us | On by default |
|---|---|---|
| Venue's own website | Jobs it lists, contacts, address | Yes |
| Food hygiene register (FSA) | Newly registered premises | Yes |
| Companies House | New companies; what a company does | Yes, with a free key |
| OpenStreetMap | Event venues, websites, phones | Yes |
| Adzuna, Reed | Job ads | No: needs written permission |
| Skiddle, Ticketmaster | Events | No: needs written permission |

Finds are matched by name and place and merged into one venue. A venue is offered only when it needs staff and has the contact details in `LEAD_NEEDS` (by default an email, a UK phone number and its own address). Staffing firms and guarding companies are recognised and left out. Recruiters' ads and unnamed clients are dropped.

Research reads each venue's own pages, follows `robots.txt`, keeps only addresses on the venue's own domain, and never keeps free-mailbox addresses. Named company directors are never offered as the person to contact. A venue's website is read again after 14 days if it had jobs or contacts to check.

## Privacy

- Objections (`optouts`) are honoured by collection and research, for a venue, a person or an address. An agency's own do-not-email list is `suppressions`.
- A pasted reply is read once, masked before the AI sees it, and never stored or logged. Only the outcome, the date, who recorded it and which message it answered are kept, on the lead.
- "Don't email us" is held on the lead for 10 minutes so it can be undone, then written to `suppressions` when the dashboard is next built.
- Chat turns pass through `redact()` before they are stored. Phone numbers are not logged.
- Reminders contain counts only: no venue, person or agency name reaches a lock screen or an email.
- The service worker stores nothing, and dashboard responses are `no-store`, so nothing private is left on a shared phone.
- A device's push address belongs to the member who turned it on last, and is deleted with their membership.
- `app/(site)/privacy/page.tsx` must match what is collected.

## Adding a way to notify people

Write a `Channel` (`lib/notify/types.ts`): is it set up, did the member ask for it, send. Add it to the list in `lib/notify/daily.ts`. Consent, access, membership and once-a-day checks already apply to every channel.

## When something is down

| Down | What still works |
|---|---|
| Database | The public site, demo and `/api/health`. Signed-in pages say to try again |
| AI, or its monthly budget is used up | Exact commands, buttons, drafts, and suggested answers to replies. Rewording a draft uses simple rules |
| A venue source | The others; that source is tried again the next night |
| Resend or push | Everything else; reminders are retried only if the job is run again that day |
| Stripe | Everything except subscribing. Statuses are checked again nightly |

## Routes

| Route | Who | What |
|---|---|---|
| `/api/dashboard` | Member | Everything the dashboard shows; an empty reply when nothing changed |
| `/api/app/brain`, `/api/app/turns` | Member | Chat and its recent history |
| `/api/app/act` | Member | One-tap actions |
| `/api/app/notify` | Member | Their own reminders |
| `/api/app/profile` | Admin | Agency details |
| `/api/billing/checkout`, `/api/billing/plan`, `/api/billing/portal` | Admin | Subscribe; change plan; card, invoices, cancelling |
| `/api/stripe/webhook`, `/api/clerk/webhook`, `/api/resend/webhook` | Signed | Billing, people, late bounces from old emails |
| `/api/cron/nightly`, `/api/cron/daily`, `/api/cron/collect?source=` | `CRON_SECRET` | Scheduled jobs; one source by hand |
| `/api/email-off` | Signed link | Turns off the daily email without signing in |
| `/api/brain`, `/api/turns`, `/api/stats` | Public | Landing-page demo and optional counters |
| `/api/health` | Public | The app is up. Never touches the database, so use this one for monitoring |
| `/api/health/ready` | Public | The database answers. Cached |

## Left over on purpose

`members.handle_hash`, `members.chat_id`, `members.morning`, `orgs.outreach_live`, `link_codes` and `processed_events.pending` belonged to iMessage and server-side sending. They stay so the previous release can still run. Remove them once a rollback is no longer wanted.
