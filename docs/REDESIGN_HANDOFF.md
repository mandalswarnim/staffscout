# Redesign handoff: shadcn shell → pages

Branch `redesign/shadcn-shell` (worktree `../staffscout-dash-shell`) holds the foundation of the
signed-in app's redesign, modelled on
[arhamkhnz/next-shadcn-admin-dashboard](https://github.com/arhamkhnz/next-shadcn-admin-dashboard)
(MIT). Build the remaining pages on a branch from it (`redesign/shadcn-pages`).

Read `CLAUDE.md` first: tenancy, privacy, outreach and access rules are unchanged. This redesign is UI
only. Don't touch `lib/`, the API routes, the database or the business rules.

## What changed

| Phase | Commit | What |
|---|---|---|
| 0 | Upgrade to Next 16 | Next 16.5.3, React 19.3.1, @clerk/nextjs 7.15.3. `middleware.ts` → `proxy.ts`, same behaviour. |
| 1 | Tailwind v4 and shadcn/ui | Two root layouts, Tailwind v4, the shadcn theme, 24 components, the `<Legacy>` wrapper. |
| 2 | App shell | Sidebar, header, breadcrumb, Ask sheet, phone tab bar, access line, page fade, skeletons. |
| 3 | Today page | The showcase page, plus the shared components in `components/app/`. |
| 4 | Redesign handoff | This file. Removed the unused old Today pieces and `app/app.css`. |

`eslint-config-next` was not upgraded: the project has no ESLint setup (no config, no lint script), and
Next 16 dropped `next lint`. The React Compiler is not enabled.

## Route and layout structure

```
app/
  (site)/                  landing page, privacy, terms, sign-in, sign-up
    layout.tsx             root layout #1: plain CSS (app/globals.css), Fontshare fonts
  (app)/                   the signed-in app
    layout.tsx             root layout #2: Tailwind + shadcn (app/(app)/app.css), Geist, Clerk, Providers
    app.css                Tailwind entry and theme tokens
    shadcn.css             shadcn's custom variants (data-active, data-open…), vendored from shadcn@4.24.1
    legacy.css             the old CSS, scoped under .legacy, for pages not yet rebuilt (generated, don't edit)
    onboarding/page.tsx    no shell (the member has no agency yet); still <Legacy>
    (shell)/               everything with the sidebar
      layout.tsx           the shell: session check, sidebar, header, access line, tab bar
      template.tsx         re-mounts per navigation: the CSS page fade (.page-enter)
      loading.tsx          skeleton while a page's server work runs
      dashboard/           Today (rebuilt), venues/, progress/, reports/, lead/[id]/ (still legacy)
      settings/            settings, team (still legacy)
  global-not-found.tsx     404 for unmatched URLs (experimental.globalNotFound in next.config.ts)
  _landing/, mirror.tsx, legal.tsx, topbar.tsx, auth-wait.tsx, globals.css, tokens.css, base.css   landing only
components/
  ui/                      shadcn components (style radix-nova, see components.json)
  app/                     StaffScout's shared app pieces (below)
  hooks/use-mobile.ts      shadcn's below-md hook (the sidebar uses it)
```

Why two root layouts: Tailwind's preflight is global, and App Router never unloads a stylesheet after a
client-side navigation. With separate root layouts, any move between the landing page and the app is a
full page load, so the landing page can never pick up Tailwind. I checked this in the browser: every
landing element's computed style matches `main`, before and after going to `/dashboard` and back.

URLs are unchanged: route groups don't appear in the address.

## Theme tokens (`app/(app)/app.css`)

- shadcn neutral palette, light only. `--radius: 0.625rem`.
- One accent: `--primary` (and `--ring`, `--sidebar-primary`) is StaffScout forest green `#3b6b3d`,
  6.3:1 against white text. Use it for the one main action on a screen, links and the active state.
  Nothing else is coloured.
- Font: Geist via `next/font/google` (`--font-geist` → `--font-sans`), self-hosted.
- Chart slots `--chart-1..5`: `#257de0` blue, `#f47230` orange, `#00b894` aqua, `#f2a600` yellow,
  `#ee7fac` pink. Run through the colour-blind validator on white: worst adjacent CVD ΔE 11.8, normal
  vision ΔE 20.5, all pass. Slots 2 to 5 are under 3:1 against white, so **every chart needs a legend
  and a table view**. Assign them in this order and never cycle; colour follows the series, not its rank.
  Use them in charts as `var(--chart-n)` through a `ChartConfig`.
- Stage dots `--stage-todo|contacted|talking|won|lost` (Tailwind `bg-stage-*`). Always next to the
  stage's name.
- Dark mode: next-themes is wired (`components/app/providers.tsx`, class strategy) but forced to light.
  To turn it on, finish the `.dark` block (the chart slots there are the validator's dark steps), check
  contrast, then remove `forcedTheme`.
- Phones: the primitives in `components/ui/` (button, input, select trigger and items, toggle, tabs,
  dropdown items, sheet and dialog close) have `max-md:min-h-11` built in, so controls are 44px below
  md without extra classes. For your own links and controls, add `max-md:min-h-11` (see the shell).
- Page fade: `.page-enter` (in `app.css`), applied by `template.tsx`. Off under reduced motion.
- No gradients, glows or emoji. Cards use `shadow-xs`. (The template's metric cards have a gradient; ours don't.)

## Components (`components/app/`)

Import with the `.tsx` extension, as the rest of the project does.

| Import | What | Notes |
|---|---|---|
| `@/components/app/page-header.tsx` | `PageHeader({ title, description?, actions? })` | Top of every page. `h1`. Actions wrap under the text on phones. |
| `@/components/app/stat-card.tsx` | `StatCard({ label, value, icon?, delta?, spark?, note?, href? })` | Figure card. `delta: { value, label }` shows +n/−n (label is read out). `spark` is recent values, oldest first. Never pass a score. |
| `@/components/app/empty-state.tsx` | `EmptyState({ title, children?, icon?, action? })` | Say why it's empty and what happens next. |
| `@/components/app/error-state.tsx` | `ErrorState({ what, onRetry? })` | "We couldn't load {what}". `useDash()` retries every 8s anyway. |
| `@/components/app/stage-badge.tsx` | `StageBadge({ status })` | A lead status as a dot plus its words (`STATUS_LABEL`), never colour alone. |
| `@/components/app/venue-card.tsx` | `VenueCard({ lead, n?, onMessage })` | Name (links to the lead page), place, stage, why now, who to ask for, Send message or Call, Not interested, and the More menu. The page owns the message sheet: `onMessage` opens it. |
| `@/components/app/lead-actions.tsx` | `LeadActions({ lead, onMessage?, align? })` | The "More" menu: open venue, send message, call, call script, next stage, Not interested. Also exports `notInterested(lead)` (moves to Not now, toast with Undo) and `advance(lead)` (next stage). All through `/api/app/act`. |
| `@/components/app/venue-trend.tsx` | `VenueTrend({ days })` | The 14-day stacked area chart with Chart/Table toggle. Reports can reuse it. |
| `@/components/app/imessage-strip.tsx` | `ImessageStrip({ linked, number })` | The quiet iMessage line. |
| `@/components/app/legacy.tsx` | `Legacy` | Wrap a page that is not rebuilt yet. Remove when you rebuild it. |
| `@/components/app/crumbs.tsx` | `PageCrumb({ label })` | Names the current page in the header breadcrumb (the lead page passes the venue's name). Renders nothing. |
| `@/components/app/ask.tsx` | `useAsk().open()`, `ASK_EVENT` | Opens the Ask StaffScout sheet from anywhere. `?ask=1` opens it on load. |
| `@/components/app/nav.ts` | `PLACES`, `SETTINGS`, `placeOf(path)` | The sidebar and tab-bar places. Add a page here to put it in the nav. |
| `@/components/app/app-sidebar.tsx`, `mobile-tabs.tsx`, `access-notice.tsx`, `providers.tsx` | shell parts | Used by the layouts only. |

shadcn components in `components/ui/`: avatar, badge, breadcrumb, button, card, chart, dialog,
dropdown-menu, field, input, label, scroll-area, select, separator, sheet, sidebar, skeleton, sonner,
table, tabs, textarea, toggle, toggle-group, tooltip. Toasts: `import { toast } from "sonner"` (the
`<Toaster>` is in the providers). Tooltips: the `TooltipProvider` is in the providers too.

Page data, unchanged: `useDash()` (`app/(app)/(shell)/dashboard/use-dash.ts`, polls `/api/dashboard`
every 8s and on the `staffscout:changed` event), `moveTo` and `useAct` (`dashboard/act.tsx`), plain-English
helpers (`dashboard/format.ts`: `whyNow`, `placeLine`, `STATUS_LABEL`, `STAGE_OF`), `nextStep`
(`dashboard/next-step.ts`). `components/app/` imports these from `app/(app)/(shell)/dashboard/`. If you
move them, move them together (for example to `components/app/data/`) and update the imports.

## Pages left for Codex

All still render inside `<Legacy>` in the new shell and work as before. Rebuild each with the
components above, then remove its `<Legacy>`.

1. **Venues** (`dashboard/venues/view.tsx`): the agreed design is a TanStack table on md and up, cards
   (`VenueCard`) on phones. Keep the filters in the address (`type`, `area`, `email`, `q`, `view=map`),
   the map view (`dashboard/map.tsx`, SVG over tiles, no map library) and "Show how far away".
   Add `@tanstack/react-table` when you build it.
2. **Progress** (`dashboard/progress/view.tsx`): a kanban board, one column per stage (To contact,
   Contacted, Talking, Done), with `StageBadge`, `LeadActions` and the `?stage=` filter that Today's
   "Your week" links to. Stage changes go through `moveTo` (the server uses `markStatus`).
3. **Lead page** (`dashboard/lead/[id]/page.tsx` and `actions.tsx`): contact details, who to ask for,
   where it is (MiniMap), why now (signals), messages. Keep the access rule: contacts and people only
   when `access(org).ok`.
4. **Reports** (`dashboard/reports/view.tsx`): reuse `StatCard` and `VenueTrend`. It is in the sidebar
   now; Settings still links to it too.
5. **Settings** (`settings/page.tsx`, `settings/link.tsx`): profile form (it posts to
   `/api/app/profile`; keep `outreachLive`, the opt-out wording and the admin-only rules), iMessage
   linking, team link, billing (`/api/billing/checkout`, `/api/billing/portal`). `id="billing"` and
   `id="imsg-h"` are link targets from the access line and the iMessage strip: keep them.
6. **Team** (`settings/team/page.tsx`): Clerk's `<OrganizationProfile>`; style it with Clerk `appearance`.
7. **Onboarding** (`app/(app)/onboarding/page.tsx`): Clerk's `<OrganizationList>`, outside the shell.
8. **The message sheet** (`dashboard/message-sheet.tsx`, with `app/sheet.tsx`): rebuild on the shadcn
   `Sheet`. Keep every step (names, loading, failed, ready, confirm, sending, sent), the rewrite
   buttons, the explicit "Send this message to …?" confirm and the test-mode line. Today, Venues,
   Progress and the lead page all open it; Today wraps it in `<Legacy>` for now.

When all are done, delete `components/app/legacy.tsx`, `app/(app)/legacy.css` and its import in
`app/(app)/app.css`, plus `app/icons.tsx`, `app/sheet.tsx`, `dashboard/venue-card.tsx`,
`dashboard/trend-chart.tsx` once nothing imports them.

## Old CSS

- `app/tokens.css`, `app/base.css`, `app/globals.css`: still the landing page's (and sign-in's, and the
  404's). Don't remove.
- `app/_landing/landing.css`: landing only.
- `app/app.css` (the old signed-in "Dose" theme): **deleted**. It was imported only by the old shell.
  `app/(app)/legacy.css` is a snapshot of it plus tokens/base/globals, scoped under `.legacy`, in a
  cascade layer below Tailwind's utilities, with keyframes renamed `legacy-*`. Generated once; don't edit.
- Old classes no longer used by any page (approximate; classes built in template strings may be missed):
  the old shell (`appbar*`, `appnav*`, `tabbar*`, `trial*`, `skip`, `appmain`), the old Today
  (`greet*`, `today`, `tray`, `vcards`, `vcard--skel`, `stages*`, `block--doing`, `doing__line`,
  `toast`, `more`), and older dashboards still in globals.css (`spot*`, `pipe*`, `lead__*`, `tile*`,
  `stats`, `board*`, `overview*`, `imsg*`, `chat-tab*`, `score-badge*`, `signals`, `sig*`).

## CSP (strict, from `proxy.ts`, unchanged)

Clerk's strict CSP puts a nonce on scripts (`'strict-dynamic'`) and allows `'unsafe-inline'` for
styles (no style nonce). What that means here:

- next-themes injects a small inline script: it gets the nonce (`Providers nonce={nonce}`, read from
  `x-nonce` in the app layout). Checked in the browser: the script has the nonce and `<html class="light">`.
- Recharts and the shadcn chart (`<ChartStyle>` writes a `<style>` tag), sonner (injects its CSS) and
  Radix (positioning in `style=""`) use inline styles. `style-src 'unsafe-inline'` allows them; no CSP
  change was needed and no violations were reported while using the chart, tooltip, toasts and sheets.
- Fonts are self-hosted by `next/font` (`font-src 'self'`).
- If you ever add a style nonce to the CSP, `'unsafe-inline'` stops applying and all of the above break.
- Our own code still has no inline styles; keep it that way.

## Gotchas

- **`cn` comes from the `cn` package** (`import { cn } from "cn"`), which is what this shadcn style
  generates. There is no `lib/utils.ts`.
- **`components/ui/` has local edits** (44px phone sizes in button, input, select, toggle, tabs,
  dropdown-menu, sheet and dialog close). `npx shadcn add <x> --overwrite` would lose them; re-apply.
- **`shadcn/tailwind.css` is vendored** as `app/(app)/shadcn.css`. Without it, `data-active:` matches
  `data-active="false"` and every sidebar item looks selected.
- **`form` is not in the radix-nova registry** (it returns an empty item; shadcn moved to `field`).
  `field` is installed; react-hook-form is not. The settings forms post to API routes, so plain forms
  with `Field`, `Label`, `Input` work.
- **Tailwind only scans** `app/(app)/` and `components/` (`@source` in `app.css`). Classes written
  anywhere else won't be generated.
- **`useEffect` bodies must not return a value.** In current Chrome `scrollIntoView()` returns a
  Promise, so `useEffect(() => el.scrollIntoView())` crashes React. Use braces.
- **Sidebar state** is the `sidebar_state` cookie, read in `(shell)/layout.tsx`. Below md the sidebar
  is a sheet; it closes itself on navigation.
- **Breadcrumbs** come from the path (`nav.ts`); use `<PageCrumb label="…">` for a better last step.
- **Next 16 regenerates `AGENTS.md`** at the repo root on `next dev`. It is left untracked.
- **`next start` without `DATABASE_URL` fails on purpose** (production refuses the in-memory store), so
  check pages with `npm run dev`. The local in-memory store is empty; I checked Today with sample data
  injected into the browser's `fetch` (nothing stored).
- **390px**: Chrome's window can't go below 500px on this machine, so I checked 390px by constraining
  the page width. All breakpoints used are 640px and up, so the layout is the same as on a 390px phone.
- **Copy**: plain, short, British English, no jargon, no scores, no model names.

## CLAUDE.md updates (it is gitignored, so apply these by hand)

Replace the architecture line about Next with:

> - Next.js 16 App Router (Turbopack), React 19.3, TypeScript strict. Route protection, the home redirect and the strict CSP live in `proxy.ts` (Next 16's name for `middleware.ts`); it runs on the Node runtime.

Replace the "Styles" line with:

> - Styles: two root layouts, so the two looks never mix and moving between them is a full page load.
>   - Landing page, privacy, terms, sign-in, sign-up (`app/(site)/`, root layout `app/(site)/layout.tsx`): Hallmark Coral theme in `app/tokens.css`, `app/base.css`, `app/globals.css`, plus `app/_landing/landing.css`. Plain CSS, no Tailwind.
>   - Signed-in app (`app/(app)/`: dashboard, settings, onboarding; root layout `app/(app)/layout.tsx`): Tailwind v4 and shadcn/ui (style radix-nova, neutral base, `components.json`). Tokens and theme in `app/(app)/app.css` (one accent, `--primary` forest green `#3b6b3d`; `--chart-1..5` validated for colour-blind readers; `--stage-*` for pipeline stages); font Geist via `next/font`; light only, wired through next-themes for later dark mode. shadcn components in `components/ui/`, shared app pieces in `components/app/` (see `docs/REDESIGN_HANDOFF.md`). Use Tailwind utilities and tokens; no inline styles except where a library sets them (Recharts, the shadcn chart).
>   - Pages not yet rebuilt sit inside `<Legacy>` (`components/app/legacy.tsx`), styled by `app/(app)/legacy.css`, a scoped copy of the old CSS in a cascade layer under Tailwind's utilities. Delete both once every page is rebuilt.
>   - `app/global-not-found.tsx` (experimental `globalNotFound`) is the 404 for unmatched URLs.

And in "Dashboard", replace the tab description with: a sidebar shell (`app/(app)/(shell)/layout.tsx`)
with Today, Venues, Progress, Reports and Settings, a bottom tab bar on phones, and "Ask StaffScout"
(the command chat) in a sheet; Today is `dashboard/today.tsx` built from `components/app/`.

The worktree's local `CLAUDE.md` already has the first two changes.
