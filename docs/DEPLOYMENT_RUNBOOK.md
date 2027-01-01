# Deployment runbook

Merging to `main` releases to production. Vercel runs `npm run vercel-build`: update the database, then build. If either step fails, the version already live stays live.

## Before merging

1. `npm test`, then `npx tsc --noEmit`, then `npm run build`.
2. `npm run test:pg` if `lib/db.ts` or `db/schema.sql` changed, and `npm run test:mobile` if a screen changed.
3. Look at the preview, signed in, on a phone-sized screen.
4. `/api/health/ready` on production says the database answers. If it doesn't, the release will fail.
5. Avoid 01:55 to 02:10 UTC, when the nightly job runs.

## Releasing the web-first relaunch

Do this once, in order.

1. Get the database answering again.
2. **Redeploy the version that is live now** (Vercel, Deployments, the live one, Redeploy). Venue emails were switched to test mode in the settings, but that only takes effect on a new deployment. Until then the live version can still email venues.
3. Set `STRIPE_PRICE_STARTER` once the live price exists, and the other settings in the [checklist](PRODUCTION_CHECKLIST.md).
4. Merge the pull requests from the bottom of the stack up, one at a time. Before deleting a merged branch, point the next pull request at `main`:
   `gh api -X PATCH repos/OWNER/REPO/pulls/N -f base=main`
5. After each one, wait for Vercel to finish, then check `/api/health/ready` and open the dashboard.
6. Repeat any earlier person opt-outs with `npm run optout -- person "Full Name"`. The new version stores them so that every copy is caught.
7. Run the nightly job once by hand, or wait for the night, then check that venues appear. The first dashboard after the release does one larger read.

## After any release

- `/api/health` and `/api/health/ready` are both fine.
- Sign in, open Today, open a venue, open a message.
- Vercel logs show no new errors for ten minutes.

## When something breaks

| What you see | First thing to do |
|---|---|
| Build fails at the database step | Check Neon: over its limit, or down? Don't skip the step; fix the database and redeploy |
| Every signed-in page says try again | Ask `/api/health/ready` with `Authorization: Bearer CRON_SECRET`: that checks now, while the public answer can be an hour old. If the database is down, check Neon's status and usage |
| Neon transfer climbing fast | Neon console, Monitoring. Roll back if it began with a release |
| Chat only understands exact commands | The AI budget is used up (`llm budget reached` in the logs) or Nebius is down. Drafts still work from the template |
| No new venues | Vercel, Cron Jobs, nightly. Run one source by hand: `npm run collect -- fsa` |
| Someone paid but is locked out | Stripe, Developers, Webhooks: resend the failed event. The nightly job also corrects it, including a first payment |
| "Subscribe" says it's closed | `STRIPE_PRICE_STARTER` is missing, or `SUBSCRIPTIONS_OPEN` is false and the agency isn't in `BILLING_TEST_ORGS` |
| No reminders | Vercel, Cron Jobs, daily. The log line `daily` shows how many members, sent and failed |
| Previews fail at once, with no log | Neon has run out of branches. Delete old `preview/` branches |
| A venue or person asks to be removed | `npm run optout -- venue "Name"` or `person "Full Name"`, the same day |

Roll back first, investigate second: see [ROLLBACK_PLAN.md](ROLLBACK_PLAN.md).

## Changing a secret

Set it in Vercel, redeploy, check, then delete the old one at the supplier. Special cases:

- `HASH_SECRET`: links in old daily emails stop working, and people who had a trial could start another.
- `VAPID_*`: every member has to turn notifications on again.
