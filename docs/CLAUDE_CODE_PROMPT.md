# StaffScout: build prompt for Claude Code

Paste everything below the line into Claude Code, run from the root of the `staffscout` repo.

---

You are my build partner for **StaffScout** at the Merry Shipmas hackathon (London, Sat 12 Dec 2026). I'm building solo. I need a working demo today by about 17:00 London time, and the final submission is due Sat 19 Dec 23:59 PT. Work fast, keep it simple, and ship in small, working steps.

## What StaffScout is
StaffScout is an AI business development assistant for small hospitality and security staffing agencies. The first user is Elite Professionals Team, a London agency supplying chefs, waitstaff, bartenders, housekeeping and SIA security. Each client is worth about £8k a month. Today, new clients are won by hand: searching LinkedIn and job boards, cold calling, emailing hiring managers, then meetings and contracts. **The hardest part is finding businesses that need staff right now.**

**The agency owner talks to StaffScout over iMessage, using the Linq API.** Venues are still contacted the normal way, by **email and phone**. iMessage is the agency's control panel, not a channel for reaching venues.

## The end-to-end flow (target)
1. **Find:** the user texts "hotels hiring chefs" or "security in Shoreditch". StaffScout pulls live job ads (Adzuna API), drops recruitment agencies, groups the ads by venue and scores each venue for urgency and fit. It replies with the top 3.
2. **Research:** the user texts "pitch 1". StaffScout finds the venue's website and a contact (a GM or HR email and the main phone number). It uses the LLM to draft a short, personal email that mentions their actual open roles.
3. **Act:**
   - "email 1" sends that email from the agency's address (Resend).
   - "call 1" replies with the venue's phone number and a 3-line call script.
4. **Track:** "pipeline" lists every deal and its stage. "won 2", "meeting 1" and "lost 3" update a deal.
5. **Stretch goals:**
   - A daily 8am text: "N venues started hiring since yesterday".
   - Inbound email replies forwarded to iMessage as alerts.
   - A pipeline dashboard page.

## What already exists in this repo (read it first)
A Next.js 15 App Router app. All its tests pass and it runs on sample data with no keys.
- `lib/brain.ts`: the text-command router. One inbound text in, one reply out, under 15s.
- `lib/jobs.ts`: Adzuna search, with a fallback to `lib/sample.ts`.
- `lib/score.ts`: groups ads by venue, filters out recruiters, scores the rest.
- `lib/pitch.ts` and `lib/llm.ts`: drafting through any OpenAI-compatible endpoint (we'll use Nebius Token Factory).
- `lib/linq.ts`: Linq send, typing indicator, inbound parsing and signature verification.
- `lib/store.ts`: in-memory store, or Upstash Redis when its env vars are set.
- `lib/privacy.ts`: HMAC-hashed user ids and redaction.
- `app/page.tsx` and `app/mirror.tsx`: the companion page, with the one-tap `sms:` START button and a live redacted mirror.
- Routes: `/api/health`, `/api/brain` (POST `{text}`), `/api/turns`, `/api/linq/webhook`.
- `npm test` runs the node:test suite in `tests/`.

## Hackathon requirements we must meet

### Linq "One Text Away" (Main challenge)
- A public HTTPS companion page with no login. Both `/` and `/api/health` must return 200.
- The Linq number saved in Merry Shipmas, plus a one-tap `sms:+1...?&body=START` button above the fold.
- `GET /api/turns` shows 5 live, redacted turns. `POST /api/brain` lets judges test the agent online.
- The task finishes in 2–4 crisp messages, each reply in under 15 seconds.
- Telemetry: client-side HMAC-SHA256 `hashed_person_id` (channel: `linq`), plus the `/u.js` snippet on the companion page. It's wired via "Connect your app" in app.merryshipmas.com/ms/build. Ask me for the exact snippet.
- A 60-second screen recording from a real iPhone showing the whole task in iMessage.
- Give 2 reviews, receive 2, and log one change made from feedback.

### Nebius (Power-Up)
- The LLM runs on open models through Nebius Token Factory, which is OpenAI-compatible. Set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`.

### Shelled AI (Power-Up, optional)
- Build one stateful feature in app.shelled.ai: the pipeline kanban dashboard. Commit it to this repo under `shelled/` as proof.

## Rules for you
- **Start by interviewing me.** Before writing code, ask me the questions in "Questions to ask me" one small batch at a time, and wait for my answers.
- **Keep a running "YOUR TO-DO" list** of everything only I can do: accounts, keys, DNS, phone steps. Show it at the start, then again whenever it changes, with exact URLs and the exact env var names to paste values into.
- **Never email, text or call a real venue** without my explicit "yes" in this chat. Until I say otherwise, set `OUTREACH_TEST_MODE=true`, which sends every outbound email to `OUTREACH_TEST_EMAIL` (my own address) and never to the venue.
- **Never commit secrets.** Keys go in `.env.local` locally and in Vercel env vars for production. Keep `.env.example` updated with every new variable.
- **Keep every reply under 15s.** Wrap external calls in timeouts and fall back gracefully (sample data, a template pitch, or "I couldn't find a contact, here's their website").
- **Prefer free tiers and plain `fetch`** over new SDKs. Add a dependency only when it clearly saves time.
- **Work in phases:** after each phase, run `npm test` and `npm run build`, commit with a clear message, then tell me what to test by hand.
- **When you're blocked on me, say exactly what you need.** Keep going on anything that doesn't depend on it.
- Write tests for new brain commands in `tests/`.

## Questions to ask me (in this order, a few at a time)
1. Which email address should outreach come from? Do we control DNS for that domain, so I can verify it in Resend? If not, should we use Resend's test sender for the demo?
2. What is my own email for `OUTREACH_TEST_EMAIL`, and which phone number should be allowlisted in Linq for testing?
3. Do I already have accounts or keys for Linq, Nebius, Adzuna, Resend, Vercel and Upstash? Go through them one by one, and for each missing one give me the signup link and exactly which value to copy.
4. Which Nebius model should we use? Suggest a fast, cheap instruct model from the Token Factory list and check its exact model id with me.
5. How should the pitch sound: formal or friendly, signed by whom, and are there any USPs to include (24h cover, SIA-licensed, rates)?
6. Which areas and sectors should the daily morning text cover, and at what time?
7. Should the agency's past clients (e.g. InterContinental O2, Marriott Marble Arch) be mentioned as social proof in pitches?

## Build phases

### Phase 0: setup check (15 min)
- Install, run the tests, run dev. Confirm `/`, `/api/health` and `/api/brain` work.
- Fix the small bug where replies say "securitys" and "waiters": add a proper plural or label per role.
- Produce the first "YOUR TO-DO" list.

### Phase 1: go live on iMessage (45 min)
- Walk me through deploying to Vercel: import the GitHub repo and add the env vars. Also walk me through Upstash Redis from the Vercel marketplace, because the in-memory store won't survive serverless.
- Walk me through getting a Linq line with `npx @linqapp/cli` (the free tier, with up to 20 allowlisted contacts). Then create the webhook subscription to `https://<app>/api/linq/webhook` for `message.received`, and save the `signing_secret`.
- Check the Linq docs at https://docs.linqapp.com/channel/imessage/llms.txt for the exact webhook signature header and payload. Fix `lib/linq.ts` `verify()` and `parseInbound()` if anything differs, and log the first real payload so we can confirm it.
- Success means I text START from my iPhone and get the help reply within a few seconds.

### Phase 2: live data and the LLM (30 min)
- Wire in Adzuna and Nebius. Confirm "hotels hiring chefs" returns real London venues in under 8s, and that "pitch 1" returns an LLM-written pitch.
- Improve scoring with live data: drop job boards and aggregators, and dedupe chains by name (e.g. "Hilton London Bankside" vs "Hilton").

### Phase 3: contact finding (45 min)
- New `lib/contacts.ts` that, for a lead:
  - finds the venue website (from the Adzuna redirect or company name, using a search API I'll provide if needed);
  - fetches the homepage plus /contact and /about with a timeout, and extracts emails, phone numbers, and named GM or HR people if visible;
  - prefers emails starting with `hr@`, `recruitment@`, `careers@`, `gm@`, `info@` or `reservations@`, in that order.
- Store the contact on the lead and show it in the pitch reply.

### Phase 4: outreach actions (45 min)
- "email 1" sends the drafted email through the Resend API (`RESEND_API_KEY`, `OUTREACH_FROM`), respecting `OUTREACH_TEST_MODE`, then marks the lead `contacted`.
- "call 1" replies with the phone number as a tap-to-call link and a 3-line call script generated from the lead.
- "edit 1 <instruction>" re-drafts the pitch with my instruction, e.g. "edit 1 shorter, mention Christmas parties".

### Phase 5: hackathon polish (30 min)
- Add the Merry Shipmas telemetry snippet and `/u.js`, using whatever I paste from the dashboard.
- Make sure the companion page shows the real Linq number, a short pitch, and the live redacted mirror.
- Script a 60-second demo: START → "hotels hiring chefs" → "pitch 1" → "email 1" → "pipeline". Rehearse it so every step replies in under 15s.
- Update the README with a clear problem/solution story and setup steps.

### Stretch (later in the week)
- Daily morning brief using a Vercel Cron that texts new venues since yesterday.
- An inbound email webhook (Resend inbound or a Gmail forward) that texts me "Venue X replied: …".
- A Shelled AI pipeline dashboard page under `/pipeline`.
- More demand signals: London premises licence applications, new venue openings, and event calendars.
- An AI call option ("call 1 ai") that reuses my existing Twilio-based AI receptionist repo (`mandalswarnim/ai-receptionist`).

Start now with Phase 0 and your first questions.
