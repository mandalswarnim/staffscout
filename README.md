# StaffScout

**Text it like a sharp BD manager.** StaffScout is an iMessage agent (built on [Linq](https://linqapp.com)) for small hospitality and security staffing agencies. It finds London venues hiring right now, ranks them by how badly they need staff, writes the outreach, and keeps the pipeline. No app, no login. It replaces Clay/Apollo, Instantly and a CRM for a 5-person agency.

Built at Merry Shipmas London (Linq Main + Nebius Power-Up). First user: a London staffing agency whose clients are worth roughly £8k/month each, all won today by cold calling.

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
Other commands: `email 1`, `call 1`, `edit 1 shorter`, `security in Shoreditch`, `more`, `pipeline`, `won 1`, `meeting 2`.

## How it works
- **Demand signals:** live job ads from the Adzuna API (last 14 days). Recruiters/agencies are filtered out, and the ads are grouped by venue.
- **Scoring:** number of open roles, how many departments are short, freshness, and sector fit (hotels/events/security).
- **Outreach:** a sub-70-word personal message from `Qwen/Qwen3-30B-A3B-Instruct-2507` on Nebius Token Factory (`https://api.tokenfactory.nebius.com/v1/`, called in `lib/llm.ts`), with a template fallback. Each draft shows the model name and latency.
- **Contacts and sending:** `pitch 1` looks for the venue's website, email and phone. `email 1` sends through Resend; unless `OUTREACH_TEST_MODE=false`, every email goes to your own test inbox. Only allowlisted iMessage contacts can send.
- **Linq:** `POST /api/linq/webhook` receives `message.received`, acks immediately, shows typing, and replies via `POST /v3/chats/{id}/messages`.
- **Judge endpoints:** `GET /api/health`, `GET /api/turns` (last 5 redacted turns), `GET /api/dashboard` (the web tester's venues, pipeline and latest draft; venue contact details left out), `POST /api/brain` `{ "text": "hotels hiring chefs" }`.
- **Privacy:** phone numbers are HMAC-hashed and never stored. Text in the mirror is redacted.

## Web
Live at [staffscout.vercel.app](https://staffscout.vercel.app).

- **`/` (landing):** the pitch, a one-tap `sms:` Text START button, and the live conversation beside it so judges can try the agent without an iPhone. A note under the button explains that iMessage replies are invite-only. "How it works" lists the three core commands and an "Under the hood" summary (data source, scoring weights, model, webhook, state, privacy, endpoints).
- **`/dashboard`:** the agency owner's daily view. It has four figures (venues found, open roles, in pipeline, won), the ranked venue table with a sector filter kept in the URL (`?sector=hotel`), the pipeline by stage, the conversation, and the latest draft with its model and latency. It refreshes every 4 seconds, and each area has loading, empty and error states. For now it shows the web tester's data, not an iMessage user's.
- **Design:** built with [Hallmark](https://github.com/Nutlope/hallmark) in its Coral theme (General Sans, Geist Mono for figures). Styles live in `app/tokens.css`, `app/base.css` and `app/globals.css`; there are no inline styles.

## Run
```bash
cp .env.example .env.local   # fill keys; everything works on sample data without them
npm install
npm run dev                  # http://localhost:3000
npm test
```
Deploy to Vercel, then point a Linq webhook subscription at `https://<app>/api/linq/webhook`:
```bash
curl -X POST https://api.linqapp.com/api/partner/v3/webhook-subscriptions \
  -H "Authorization: Bearer $LINQ_API_KEY" -H "Content-Type: application/json" \
  -d '{"target_url":"https://<app>/api/linq/webhook?version=2026-02-03","subscribed_events":["message.received"]}'
```
Put the returned `signing_secret` in `LINQ_WEBHOOK_SECRET`, and list the numbers that may use the agent in `LINQ_ALLOWED_NUMBERS` (comma-separated). Everyone else is ignored without a reply. On Vercel, set the Upstash env vars so state survives across instances.

## TODO
- More signals: new premises licence applications, venue openings, event calendars
- Find the GM/HR contact per venue, and send email outreach directly
