# StaffScout

A web app for small London agencies that supply hospitality and security staff. It finds venues that may need staff, shows why and who to ask for, writes the first message, and reminds you who to follow up with.

You review every message and send it from your own email. StaffScout never emails a venue.

Agencies sign up on the web, try it free for 14 days, and subscribe through Stripe. Nobody can use the app without a card: adding one starts the trial, and it is charged when the trial ends unless they cancel. `SUBSCRIPTIONS_OPEN` only decides whether the public can add a card yet. While it is false, anyone can create an account, but only agencies in `BILLING_TEST_ORGS` can start. The demo on the home page is open to everyone.

## What a member does

1. Sign up, name the agency, say which staff it supplies and add a card.
2. See today's best venues, each with a reason and contact details.
3. Open a venue, review the message, and open it in their own email app, Gmail or Outlook (or copy it).
4. Tap "I've sent it". StaffScout records it and sets reminders for 3 and 7 days later.
5. Move the venue along as they reply, meet or book.

"Ask StaffScout" does the same by typing: `hotels hiring chefs`, `pitch 1`, `edit 1 shorter`, `call 1`, `wrong 1` (research the contact again), `security in Shoreditch`, `pipeline`, `won 1`, or plain English.

## Run it

Needs Node 22.20 or later. Clerk development keys with Organizations turned on are required; everything else in [.env.example](.env.example) is optional locally.

```bash
cp .env.example .env.local
npm ci
npm run dev                  # http://localhost:3000; in-memory data without DATABASE_URL
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests. No database or keys needed |
| `npm run test:pg` | The database tests, on a throwaway database on this machine (`LOCAL_PG_URL`) |
| `npm run test:mobile` | Browser tests at three phone sizes |
| `npm run eval:chat` | Scores the chat on sample conversations (needs the AI keys) |
| `npx tsc --noEmit`, `npm run build` | Type-check and production build. Run one after the other |
| `npm run db:migrate` | Applies `db/schema.sql`; safe to repeat |
| `npm run collect -- fsa` | One nightly source by hand |
| `npm run usage` | Who signed up, uses it and pays (counts only) |
| `npm run optout -- venue "Name"` or `person "Full Name"` | Records a privacy objection |
| `npm run rivals`, `npm run report` | Staffing firms in the store; quality of the contact research |

## Guides

- [Architecture](docs/ARCHITECTURE.md): how it fits together, routes, where venues come from, privacy rules
- [Production checklist](docs/PRODUCTION_CHECKLIST.md): accounts, settings and checks before launch
- [Deployment runbook](docs/DEPLOYMENT_RUNBOOK.md): releasing, and what to do when something breaks
- [Rollback plan](docs/ROLLBACK_PLAN.md)
- [Interface guide](docs/REDESIGN_HANDOFF.md), [chat models](docs/CHAT_MODELS.md), [security audit](docs/SECURITY_AUDIT.md), [research sample](docs/lead-quality-report.md)
