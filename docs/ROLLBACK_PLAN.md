# Rollback plan

## Going back a version

Vercel, Deployments, pick the last good one, **Instant Rollback**. It takes about a minute and changes no data. Afterwards Vercel stops releasing new merges by itself until you promote a deployment again.

**Settings are not rolled back.** An old deployment keeps the settings it was built with.

**Releases before January 2027 let people in without a card.** Going back to one lets new accounts use StaffScout without a card again while `SUBSCRIPTIONS_OPEN` is false, and agencies whose older trial is still running get back in.

## Going back from the web-first relaunch

Roll back only to the version redeployed in step 2 of the [release steps](DEPLOYMENT_RUNBOOK.md#releasing-the-web-first-relaunch), never to an earlier one. Earlier versions can email venues for real.

| Part | After going back |
|---|---|
| Database | Nothing to undo. The relaunch only adds tables and columns, and the old version ignores them |
| Trials | Agencies that joined during the relaunch keep their 14 days |
| New £29 subscribers | Keep access. The old version doesn't know about one-person plans, so it won't limit people |
| Reminders | Stop: the old version doesn't send them. Members' choices are kept |
| Job ads | The old version shows Adzuna and Reed ads again. Remove their keys from the settings and redeploy if permission hasn't been given |
| iMessage and morning messages | The old version has them again. Remove the Linq keys to keep them off |
| Website | Describes the old product and price again |

So prefer a small fix to a rollback, unless people can't sign in, pay or see their venues.

## The database itself

- Migrations only add. Never edit production by hand to "undo" one.
- For damaged data, use Neon's restore to a **new branch** from just before the problem, check it, then copy back only the rows needed. How far back you can go depends on the Neon plan.
- Restoring the whole database also loses everything agencies did since, so it is the last resort.

## Turning one part off without a rollback

Change the setting in Vercel and redeploy.

| To turn off | Setting |
|---|---|
| Notifications | Remove `VAPID_PRIVATE_KEY` |
| Daily email | Remove `NOTIFY_FROM` |
| AI | Remove `LLM_API_KEY` (commands and templates carry on) |
| New subscriptions and plan changes | `SUBSCRIPTIONS_OPEN=false`, and empty `BILLING_TEST_ORGS`. Cancelling, cards and invoices keep working. New accounts can't use the app until it is open again |
| A job or event source | Take it out of `LICENSED_SOURCES`; its venues disappear at once |
| Looking up venue websites | `CONTACT_LOOKUP=off` |
