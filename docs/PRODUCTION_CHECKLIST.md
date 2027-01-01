# Production checklist

Tick these before inviting a paying customer. Setting names are explained in [.env.example](../.env.example).

## Accounts

- [ ] **Neon**: on a plan that doesn't stop at a transfer limit, with a spending alert
- [ ] **Vercel**: on a plan that allows commercial use, with a spending alert
- [ ] **Vercel**: Preview is unticked on the Neon database variables, so previews can't reach production data
- [ ] **Nebius**: Zero Data Retention turned on
- [ ] **ICO**: data protection fee registered
- [ ] **Clerk**: Organizations on; webhook to `/api/clerk/webhook` for `organization.*`, `organizationMembership.*` and `user.deleted`

## Settings in Vercel (Production)

- [ ] `DATABASE_URL`, `APP_URL`, `HASH_SECRET`, `CRON_SECRET`
- [ ] Clerk keys and `CLERK_WEBHOOK_SIGNING_SECRET`
- [ ] `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PORTAL_CONFIGURATION`
- [ ] `STRIPE_PORTAL_SWITCH_CONFIGURATION`: only Starter is offered until this is set
- [ ] `STRIPE_PRICE_STARTER`: checkout stays closed without it
- [ ] `STRIPE_PRICE_ID`: the £49 Team price, which earlier subscribers are on too
- [ ] `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`
- [ ] `COMPANIES_HOUSE_API_KEY`
- [ ] `LICENSED_SOURCES`: empty unless a source has agreed in writing
- [ ] `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS`, `COMPANY_EMAIL`: shown on the privacy and terms pages
- [ ] Reminders (optional): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`; for the daily email also `RESEND_API_KEY` and `NOTIFY_FROM`
- [ ] `NIGHTLY_HEARTBEAT_URL` (optional): tells you when a night is missed

## Stripe

- [ ] Both live prices are the same amounts, in pounds, as `lib/plans.ts`, and belong to two separate Stripe products (Stripe can’t switch between prices of one product)
- [ ] The names and descriptions of both products are up to date: members see them when they confirm
- [ ] The customer portal allows card changes, invoices and cancelling, and does not offer changing plan (the app does that, with checks, through the second configuration)
- [ ] The webhook sends `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `subscription_schedule.created`, `subscription_schedule.updated`, `subscription_schedule.released`, `subscription_schedule.canceled`, `invoice.paid` and `invoice.payment_failed`
- [ ] A restricted key can read Prices and PaymentMethods (without the second, repeat trials on one card aren't caught), and write Customers, Checkout Sessions, Customer portal, Subscriptions and Subscription Schedules
- [ ] Stripe's reminder email before a trial ends is on (Billing settings), and the card-first trial was tried on a preview with test cards
- [ ] Tried for real with our own agency in `BILLING_TEST_ORGS`, before `SUBSCRIPTIONS_OPEN=true`
- [ ] To open payments for one agency: have them sign up, add their `org_...` id (Clerk, Organizations) to `BILLING_TEST_ORGS`, and redeploy. Until then they can sign in but only see Billing and Settings
- [ ] Emails for failed payments are on
- [ ] When every retry of a failed payment has failed, Stripe cancels the subscription (Billing settings)

## Try it, signed in as a new person

- [ ] Before adding a card, every dashboard page goes to Billing
- [ ] Sign up, name the agency, pick staff, add a card, and reach a venue with a message ready within about two minutes
- [ ] Open the message in an email app on an iPhone, on an Android phone, and in Gmail and Outlook on a computer
- [ ] "I've sent it" moves the venue to Contacted and sets a reminder
- [ ] A second agency sees none of the first one's venues in progress
- [ ] Subscribe with a test card on a preview, then cancel in the portal
- [ ] Turn on notifications on a phone and get the test message
- [ ] Open the site at phone width and on a computer, with no errors in the browser console

## Watching it

- [ ] An uptime monitor on `/api/health` (not `/api/health/ready`, which wakes the database)
- [ ] Someone looks at Neon's data transfer daily for the first week
