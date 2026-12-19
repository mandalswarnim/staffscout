# StaffScout security audit (19 Dec 2026)

Scope: every route under `app/api/**`, `proxy.ts`, `next.config.ts`, pages that read data on the server, `lib/**`, the whole git history, and the live settings in Vercel, Clerk, Stripe, Neon and DNS (read only). Checked against the rules in `CLAUDE.md` and `README.md`: tenancy, `access()`, webhooks, privacy and PECR.

The fixes come in four PRs, one per phase, each stacked on the one before:

| Phase | What | PR |
|---|---|---|
| 1 | Access and tenancy | #39 |
| 2 | Webhooks, cron and limits | #40 |
| 3 | SSRF, injection and the LLM | #41 |
| 4 | Headers, privacy and logging | #42 |

## Summary
- **Nothing critical.** No way found for one agency to read or change another's data, to run the agent without `access()`, or to trigger a send without a signed webhook or `CRON_SECRET`.
- **One high finding, a live change:** `swarnimmandal.me` has no DMARC record, so anyone can send mail that claims to be `outreach@swarnimmandal.me`, and Gmail and Yahoo expect DMARC from bulk senders.
- **No secrets in git history** (125 commits scanned). **No vulnerable dependencies** (`npm audit`: 0).

## Findings

Severity: critical, high, medium, low. Status: fixed in PR #N, needs your decision, or live change pending (see "Live changes waiting for approval").

| # | Severity | Finding | Where | Status |
|---|---|---|---|---|
| 1 | High | No DMARC record for `swarnimmandal.me`, the domain outreach is sent from. Anyone can spoof `outreach@swarnimmandal.me` and nothing reports it; Gmail and Yahoo expect DMARC from bulk senders. SPF (on `send.`) and DKIM (`resend._domainkey`) are in place. | DNS | Live change pending (L1) |
| 2 | Medium | Wrong `LINK` codes were not limited. A sender could keep texting guesses; a correct guess would link their phone to someone else's account and its pipeline. Codes have 40 bits of entropy and last 15 minutes, so this was hard in practice, but there was no cap at all. Now 5 tries per sender per 15 minutes, counted in the database so it holds across serverless instances. | `app/api/linq/webhook/route.ts:30`, `lib/db.ts` | Fixed in PR #40 |
| 3 | Medium | Prompt injection into outreach: venue names, locations and "why" text come from scraped sites and job boards and go into the LLM prompt. A hostile venue could make the model put a link or another email address in the message. The recipient, the sign-off and the opt-out line are already added in code, so the model can't change who gets the email or remove the opt-out, and it never sees another agency's data. Now any sentence from the model with a link, web address or email address is dropped, and scraped fields are cut to a safe length before they reach the prompt. | `lib/pitch.ts:57` | Fixed in PR #41 |
| 4 | Medium | Preview deployments carry the production database credentials (`DATABASE_URL`, `PGPASSWORD`, `POSTGRES_*` and the rest are set for Preview as well as Production). The Neon integration overrides them with a branch per preview at deploy time, so previews normally use their own branch, but the project-level Preview values still point at production, so any preview where that override doesn't happen reads and migrates the production database. Previews are behind Vercel SSO, which limits who can reach them. | Vercel env | Needs your decision (L2) |
| 5 | Medium | `robots.txt` rules from venue sites were turned into regular expressions. A hostile rule such as `/*a*a*a*a*a*a*a*a*a*b` makes matching take exponential time and can stall the nightly run. Replaced with a linear wildcard matcher. | `lib/contacts.ts:523` | Fixed in PR #41 |
| 6 | Low | Links on the venue page (`website`, `linkedin`, `instagram`, a person's page, a signal's page) come from scraped data and were rendered as `href` without checking the scheme. React 19 blocks `javascript:` links and the CSP blocks inline script, but a `data:` or other odd link could still be shown. Now only `http:` and `https:` links are rendered as links. | `app/(app)/(shell)/dashboard/lead/[id]/page.tsx:139` | Fixed in PR #41 |
| 7 | Low | `/api/app/act` with `verb: "edit"` saved the agency's edits before `access()` was checked, so a blocked agency could still change saved drafts (it couldn't draft, send or see contacts). `keepEdits` now checks `access()`. | `lib/act.ts:87`, `app/api/app/act/route.ts:32` | Fixed in PR #39 |
| 8 | Low | The Linq chat id went into the typing URL without encoding (it is URL-encoded for sending). It comes from a signed webhook, so this is hardening. | `lib/linq.ts:23` | Fixed in PR #40 |
| 9 | Low | A signed Linq webhook with a body that isn't JSON threw before the handler and returned a 500. Now answered with 400. | `app/api/linq/webhook/route.ts:20` | Fixed in PR #40 |
| 10 | Low | Error logs could hold personal data: a failed Resend call logged Resend's whole reply (which can repeat the recipient address), and a failed Linq send logged Linq's reply. Both now log the status and a redacted, shortened message. | `lib/email.ts:48`, `lib/linq.ts:17` | Fixed in PR #42 |
| 11 | Low | HSTS comes only from Vercel's default (`max-age=63072000`, no `includeSubDomains`). Now set by the app with `includeSubDomains`, plus `Cross-Origin-Opener-Policy: same-origin-allow-popups` (keeps OAuth pop-ups working). | `next.config.ts:3` | Fixed in PR #42 |
| 12 | Low | The group-domain email rule accepts an address whose domain name sits inside the site's domain name (`soho@firmdale.com` for `firmdalehotels.com`). A hostile site such as `barclays-bar.co.uk` that names a London venue could therefore get `someone@barclays.com` emailed. Free mailboxes are already excluded. Tightening it would lose real group addresses. | `lib/contacts.ts:168` | Needs your decision |
| 13 | Low | Neon: no IP allow list and public connections allowed (the IP allow list is a paid Neon feature). Access still needs the password. | Neon project | Needs your decision |
| 14 | Low | Neon: a leftover branch `preview/redesign/shadcn-pages` (PR #35 is merged) holds a full copy of production data. | Neon | Live change pending (L3) |
| 15 | Low | The Stripe sandbox webhook (`we_1UmtZe…`) still points at the production URL. Production checks the live secret, so every sandbox event fails with 400; it is noise, and Stripe will email about failures and later disable it. | Stripe sandbox | Live change pending (L4) |
| 16 | Low | Clerk sessions last up to 7 days with no inactivity timeout, and MFA is optional. Reasonable for now; worth an inactivity timeout once agencies hold real pipelines. | Clerk prod and dev | Needs your decision |
| 17 | Info | `processed_events` (webhook dedupe, morning ids and now link-try counters) is never pruned. Small rows, but it grows forever. A nightly delete of rows older than 30 days would do; it needs a `created_at` column, so it is left for a schema change. | `db/schema.sql:82` | Needs your decision |

## Checked and fine
- **Auth:** every signed-in route (`/api/app/*`, `/api/dashboard`, `/api/billing/*`, the dashboard, settings and lead pages) calls `session()` and returns `unauthorized()` (or redirects) without one; `proxy.ts` also protects them. Billing (`checkout`, `portal`) and the agency profile need `isAdmin`.
- **`access()`:** checked in every entry point that runs the agent: the Linq webhook, `converse()` (dashboard chat and `act`), `act`, `message`, `send`, `setStage`, the morning message and the dashboard's contact data.
- **Tenancy:** every lead, search, turn, usage and suppression query is scoped by `org_id` (and `user_id` for searches). `findLead` falls back to the shared venue store only, which is public business data by design. New tests in `tests/tenancy.test.ts` try another agency's lead id through every action.
- **Demo:** runs on a separate in-memory store per tab with sample data; no contact lookups, email, blocking or morning settings; 10 a minute per IP on each instance, 10 a minute per client and 400 a day in Postgres (`reserve_usage` locks the org row, so the caps hold under concurrency).
- **Webhooks:** Stripe (`constructEvent`, 5-minute tolerance), Clerk (`verifyWebhook`, Svix) and Resend and Linq (`signedBy`: HMAC-SHA256, constant-time compare, 5-minute replay window) all verify the raw body before any work, dedupe with `firstTime`, and `forget` on failure. Without a secret, production refuses all of them.
- **Cron:** `CRON_SECRET` compared in constant time; production refuses without it. Live check: `/api/cron/morning` and `/api/cron/nightly` answer 401 without it.
- **Link codes:** 8 characters from a 32-letter alphabet (`randomBytes`, no modulo bias), single use, 15 minutes, one live code per member. Handles are only stored as `hashUser()` HMACs, and production refuses to run without `HASH_SECRET`.
- **SQL:** every query in `lib/db.ts` is a Neon tagged template; no string-built SQL.
- **Email headers:** the subject has control characters removed, the display name drops quotes, angle brackets and control characters, `reply_to` must match a single-address pattern, and the recipient goes in a JSON array to Resend's API (no raw headers).
- **XSS:** no `dangerouslySetInnerHTML` except shadcn's chart style tag, built from static config. React escapes scraped text.
- **Open redirects:** `/?home` only chooses between fixed paths; Stripe success, cancel and return URLs are built from `APP_URL`; Clerk's `fallbackRedirectUrl` is a fixed path and Clerk refuses redirects to other origins (no allow-listed redirect URLs in prod).
- **SSRF:** every fetch of a scraped URL goes through `venueFetch`: http(s) only, no ports or credentials, a real hostname, the address checked at connect time (no private, loopback, link-local, metadata or IPv4-mapped addresses, so DNS rebinding can't slip through), each redirect checked again, at most 5 hops, a size cap and a timeout.
- **Secrets in the browser:** only `NEXT_PUBLIC_CLERK_*` and `NEXT_PUBLIC_MAP_TILES` are public, none secret.
- **Optouts:** collection (`absorb`) skips opted-out venues and rivals, research skips opted-out venues, people and bounced emails, and every live send checks the agency's suppressions and bounced addresses first.
- **Headers in production:** strict CSP with a nonce and `strict-dynamic`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action` limited to Stripe, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` limiting camera, microphone and geolocation.
- **Vercel:** preview deployments are behind Vercel SSO (302 to `vercel.com/sso-api`). Preview uses Stripe's sandbox key; Production uses a restricted live key (`rk_live`).
- **Stripe live:** one webhook, to production, for exactly the six events the handler uses.
- **Clerk:** dev and prod match: public sign-up, disposable emails blocked, HIBP checked on sign-up and sign-in, lockout after 10 tries for an hour, enumeration protection, MFA available (authenticator and backup codes), Google and LinkedIn on, Apple off; no extra redirect URLs.
- **Dependencies:** `npm audit` reports 0 vulnerabilities (production and dev).

## Live changes waiting for approval
Nothing below has been changed. Each is the exact command to run once you approve it.

- **L1. Add a DMARC record** (finding 1). Start with `p=none` to collect reports for a week or two without affecting delivery, then move to `p=quarantine`. Replace the report address with an inbox you read:
  ```bash
  vercel dns add swarnimmandal.me _dmarc TXT "v=DMARC1; p=none; rua=mailto:YOUR-INBOX@example.com; adkim=r; aspf=r; pct=100"
  ```
  Later, after checking the reports:
  ```bash
  vercel dns ls swarnimmandal.me | grep _dmarc        # note the record id
  vercel dns rm <record-id>
  vercel dns add swarnimmandal.me _dmarc TXT "v=DMARC1; p=quarantine; rua=mailto:YOUR-INBOX@example.com; adkim=r; aspf=r; pct=100"
  ```
- **L2. Take the production database credentials out of Preview** (finding 4). Only after confirming previews still get their own branch (the Neon integration sets them per deployment). For each of `DATABASE_URL DATABASE_URL_UNPOOLED PGHOST PGHOST_UNPOOLED PGUSER PGPASSWORD PGDATABASE POSTGRES_URL POSTGRES_URL_NON_POOLING POSTGRES_URL_NO_SSL POSTGRES_PRISMA_URL POSTGRES_USER POSTGRES_PASSWORD POSTGRES_HOST POSTGRES_DATABASE`:
  ```bash
  vercel env rm NAME preview
  ```
  These are managed by the Neon integration, so check in the Vercel dashboard (Storage → the Neon store → Settings) first; the safer route is unticking "Preview" for the store's environment variables there while keeping "Create database branch for deployment: Preview" on.
- **L3. Delete the leftover Neon branch** (finding 14):
  ```bash
  neonctl branches delete preview/redesign/shadcn-pages --project-id red-bread-56517673
  ```
- **L4. Disable the sandbox Stripe webhook** that points at production (finding 15):
  ```bash
  stripe webhook_endpoints update we_1UmtZeGWDwMl6YhrqDnlI6dc --disabled=true   # in the sandbox, not --live
  ```

## Secrets to rotate
None. No key, token, password or connection string was found in any of the 125 commits (pattern scan for Stripe, Resend, Clerk, Svix, AWS, Google, GitHub, Slack and Postgres secrets, private keys, JWTs and `NAME=value` lines; `gitleaks` and `trufflehog` aren't installed). `.env.example` only ever held placeholders and non-secret settings. Local secret files live outside the repo in `~/Secrets/staffscout/` and were not opened.

## Dependencies for Codex
`npm audit` found no known vulnerabilities, so there is nothing to upgrade for security.
