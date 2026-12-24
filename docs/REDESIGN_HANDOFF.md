# StaffScout interface guide

The dashboard redesign shipped in PR #35. The public site and signed-in app have separate root layouts. Navigation between them reloads the document.

## Where to make changes

- `app/(site)/layout.tsx` loads the Coral theme from `app/globals.css`, `base.css` and `tokens.css`. Landing-specific rules live in `app/_landing/landing.css`. Sign-in, sign-up, privacy and terms share the public theme. The privacy page uses the plain CSS table. `app/global-not-found.tsx` imports public styles independently.
- `app/(app)/layout.tsx` wraps onboarding and the agency app in Clerk and the app providers. `app/(app)/app.css` supplies Tailwind v4, Geist and shadcn tokens. Use `--primary` for the green accent and `--stage-*` for progress. The current theme is light.
- `app/(app)/(shell)/layout.tsx` owns the collapsible sidebar and phone navigation. Keep `components/app/nav.ts`, breadcrumbs and mobile tabs in sync. The sidebar uses the `sidebar_state` cookie. Ask opens a sheet from the header or phone tabs.
- Keep reusable primitives in `components/ui` and agency components in `components/app`. Use `cn` for conditional classes. Keep site CSS out of the app layout.

## Dashboard data and actions

Paths below are relative to `app/(app)/(shell)/dashboard`.

| Screen | Implementation |
|---|---|
| Today | `today.tsx` combines the overview, best venues and follow-ups due. `lib/overview.ts` calculates the figures. |
| Venues | `venues/` uses TanStack Table on larger screens and cards on phones. `map.tsx` draws SVG over tiles calculated in `lib/tiles.ts`. Keep provider attribution visible. |
| Venue detail | `lead/[id]/` shows signals and contact information. `message-sheet.tsx` handles review, opening the message in the member's own email, and marking it sent. |
| Progress | `progress/` groups the agency pipeline by stage. Keep the stage menu usable without dragging. |
| Reports | `reports/` shows new venues and team progress. `components/app/venue-trend.tsx` pairs the Recharts trend with a legend and table. Preserve the hiring, opening and event series order and chart tokens. |

`use-dash.ts` reads `/api/dashboard` on visible mount, on return after 30 seconds, on activity after two minutes and on `staffscout:changed`. `act.tsx` posts actions to `/api/app/act`. Ask sends commands to `/api/app/brain`. Keep entitlement, suppression and sending decisions on the server. Use `markStatus` for stage transitions.

## Checks before shipping

Run the checks in the README. On a preview with test data, check phone and desktop navigation, keyboard focus when closing sheets, loading and empty states, a populated lead, map attribution, the chart table and a lapsed agency. Check the browser console for CSP violations with `proxy.ts` enabled and verify that a full reload across layouts preserves the selected agency.
