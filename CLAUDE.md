# our-money (한지붕)

Household budget app for a couple (person `a` = repo owner, `b` = partner). Korean UI. Two users only. **Public repo**: real names, emails, amounts and connection info never go in; examples use the fictional 현빈 (`a`) and 예진 (`b`).

## Layout
- `apps/web` — Next.js 16 static export (PWA), live at https://our-money-sage.vercel.app
- `apps/mobile` — Kotlin Multiplatform: `core` (models, calc, Supabase), `ui` (Compose MP), `androidApp`, `iosApp` (placeholder). The Android app is **hybrid**: `MainActivity` hosts the web app in a WebView (screens are built once, on the web); only Android-only features (card-notification logging, widgets) are native. Google login opens in a Custom Tab and returns via `ourmoney://auth-callback`.
- `supabase/` — `schema.sql` + `migrations/` (shared by web and mobile)
- `PRODUCT.md` — product source of truth; `CHANGELOG.md` — versions
- `README.md` — portfolio overview (screenshots, diagrams, minimal text); `docs/GUIDE.md` — demo-data walkthrough; `docs/DECISIONS.md` — design decisions with alternatives and diagrams (hybrid app, no backend, sync, …); `docs/ARCHITECTURE.md` — calc rules, data model, security, performance, dev rules; `docs/SETUP.md` — self-hosting. Screenshots in `docs/screenshots/` are taken from demo data (static build, 390px @2x, JPEG), dark theme by default (`light.jpg` is the one light shot)
- `docs/design-system/` — design source of truth: `tokens.json`, rules in `README.md`, per-component `README.md` + live `preview.html`. `DESIGN.md` only points into it (no values of its own).
- `scripts/secret_check.py`, `.githooks/`, `.github/` — secret blocking, CI, PR rules, releases

## Stack
- Supabase: Postgres + Google OAuth + RLS (`members` email allowlist) + Realtime. No custom backend.
- Mobile: Kotlin 2.4.21, Compose MP 1.12.2, AGP 9.5.0, Gradle 9.8.2, supabase-kt 3.8.0, compileSdk 37, minSdk 26.

## Commands
- Web dev: `cd apps/web && WATCHPACK_POLLING=true npx next dev --webpack -p 3000` (polling is required on /mnt/c)
- Web deploy (user runs it; prod deploy is blocked for Claude): `npx vercel deploy --prod --yes --cwd apps/web`
- Mobile: `cd apps/mobile && source env.sh && ./gradlew :core:jvmTest :androidApp:assembleDebug`
- Secrets: `python3 scripts/secret_check.py` (hook: `git config core.hooksPath .githooks`)
- Design previews: `python3 scripts/design_preview.py`, then open `docs/design-system/index.html` (generated, not committed). The same command regenerates everything derived from `tokens.json` (committed; CI `--check` fails on drift): `apps/web/src/app/tokens.css` (new token names only; the old-name aliases were removed in PR 9-2, old → new map in `docs/design-system/migration-map.md`), `apps/web/src/lib/tokens.gen.ts`, the manifest `theme_color`, and Android `res/values{,-night}/ds_colors.xml` + `DsColors.kt` (widget and window colors)
- GitHub CLI: `~/.local/bin/gh` (repo `jojaden/our-money`, public)

## Git workflow
- `main` is protected: branch (`feat/…`, `fix/…`, `docs/…`) → PR → CI green (`비밀값 검사`, `웹 빌드`, `모바일 테스트·빌드`, `PR 규칙 점검`) → merge. No force push.
- Commit messages in Korean: `무엇 — 어떻게`, body says why. End with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- User-visible change → one line under `## 다음 버전` in `CHANGELOG.md` plus a `- **DB 이전:**` line (migration file to run, or 없음). Otherwise label the PR `변경기록 없음`.
- Release: rename `다음 버전` → `vX.Y.Z — YYYY-MM-DD`, add an empty `다음 버전`, bump `apps/web/package.json` version + `versionName` (and `versionCode` +1), merge, then `git tag -a vX.Y.Z` on main and push the tag (`release.yml` publishes the GitHub Release). Ask the user before tagging.

## Before any deploy or app release
Applies to every build that reaches users:
- web production deploy (Vercel);
- Android: any Play track upload (internal, closed, production) or an APK/AAB handed to anyone;
- iOS: TestFlight or App Store.

Steps:
1. Run the Cloudflare `security-audit` skill in **full audit mode with the `standard` profile** on the repo (install if missing: `npx skills add cloudflare/security-audit-skill`). Include `apps/mobile` in scope for app releases.
2. For Android releases, also run `android-skills:android-permissions-security`, `android-skills:android-intent-security` and `android-skills:play-policy-insights`.
3. Fix every confirmed finding or get the user's sign-off before releasing, and report the run directory.

## Android work
Use the `android-skills` plugin (install: `/plugin install android-skills@android-skills`). Invoke the matching skill with the Skill tool before writing code:
- UI: `android-skills:edge-to-edge`, `android-skills:adaptive`, `android-skills:navigation-3`, `android-skills:navigation-event`, `android-skills:jetpack-compose-performance`
- Widget: `android-skills:glance-canonical-layouts`, `android-skills:glance-appwidget-updates-and-memory`
- Security (notification listener, intents, permissions): `android-skills:android-permissions-security`, `android-skills:android-intent-security`
- Build, tests, release: `android-skills:testing-setup`, `android-skills:r8-analyzer`, `android-skills:anr-audit-and-fix`, `android-skills:android-cli`
- Before a Play upload: see "Before any deploy or app release"
- Note: `android-skills:agp-9-upgrade` does not support KMP projects; don't use it here.

## Design work (web and mobile)
Before designing or changing UI layout, animation, transitions, effects, or components (the web PWA included), invoke the matching `android-skills` with the Skill tool and apply its guidance:
- Layout across window sizes, panes, nav bar vs rail, pointer and keyboard: `android-skills:adaptive`
- Insets, safe areas, system bar legibility, keyboard (IME) overlap: `android-skills:edge-to-edge`
- Back gestures, predictive back, dismissing sheets and overlays with animation: `android-skills:navigation-event`
- Screen structure, dialogs, bottom sheets, list-detail: `android-skills:navigation-3`
- Animation and frame cost (dropped frames, recomposition): `android-skills:jetpack-compose-performance`

On the web, apply the principles (window size classes, `env(safe-area-inset-*)`, history-based back, cheap compositor-only animation) rather than the Compose APIs. In each stage write-up, say which skill shaped which change.

## Astryx (UI reference, not a dependency)
The `astryx` CLI (design-system catalog on this machine) is a **reference** for UI work; `docs/design-system/` tokens and component rules always win. Details: `docs/design-system/README.md` › "Astryx 참고".
1. **State the screen's purpose and constraints first:** who uses it, the main task, what to show, mobile (390px first), and what design to keep — not "make a dashboard".
2. **Start from a template:** `astryx build "<screen in English>"` names a template plus the blocks/components to combine; it does not build the screen. Keyword search — write the query in **English** (Korean finds almost nothing). Read templates with `astryx template <name>` (no path).
3. **Check the real API while building:** `astryx search`, `astryx component <Name> --dense` for anatomy, props and Do/Don't, so no component or prop is invented. Take the structure and guidance; implement with this repo's components and `tokens.css` variables.
4. **Align with theme and tokens:** no per-screen colors or spacing; new values go only in `tokens.json`.
Without the user's approval: no `@astryxdesign/*` or StyleX in `apps/web`, no `astryx init`, no `astryx template … <path>` scaffolding into the repo, no swapping an existing component for an Astryx one — explain scope, benefit and cost first.

## Rules
- UI work follows `docs/design-system/`: its token names (CSS variables from the generated `tokens.css`; change values only in `tokens.json`) and component rules. Mark people with `PersonMark` (P1: a person silhouette in a circle; joint = two overlapping circles; person colors; never initials). Put it next to a visible name or give it an accessible `label` (a/b differ by color only).
- Keep calc logic identical in `apps/web/src/lib/calc.ts` and `apps/mobile/core/.../calc/Calc.kt`; add a `core` test for any change.
- Schema changes: add a new file in `supabase/migrations/` and mirror it in `schema.sql` (PR check enforces). `schema.sql` is a clean fresh-install definition: edit the table/function in place, never append `alter`s.
- Membership is bound to the auth account: `is_member()`/`current_person()` check `members.user_id = auth.uid()` (never the JWT email claim). `ensure_user()` binds on first login only for a confirmed account whose Google identity (`auth.identities`) has the member's email. anon has no table privileges; keep it that way for new tables (`revoke all … from anon`).
- Writes: send back the `rev` you read (optimistic lock; a stale rev fails with SQLSTATE `OM409` → reload, don't retry). Never send `rev: null` (Kotlin Json `explicitNulls = false`). `created_*`, `updated_*`, `rev` and `history` are filled by triggers; don't write them yourself, and strip them when copying a row into a new one.
- Writes that must land together (month + items, plan item + month item, delete + deactivate) go in one `apply_batch` call (web: `store.batch([upsertOp(…), deleteOp(…)])`). Send full rows, sorted by id, each id once per op (a repeat is rejected with `22023`). Limits: 500 rows per batch, 200 rows per UPDATE/DELETE statement (`OM413`); since `migrations/014` `apply_batch` writes rows with the same columns in one statement and splits them into 200-row chunks itself.
- Retry only `RetryableError` (network, 5xx, 429, 40001, 40P01) with capped backoff and jitter; re-sending is safe because writes are id upserts and identical content is skipped before the rev check. Keep unsent writes in the outbox, never drop them.
- Reads: PostgREST returns at most 1000 rows. Page every list with keyset (`id`, or `date, id` for spendings), never OFFSET.
- Value limits live in DB CHECKs (`migrations/005`); mirror them in inputs (`MAX_SPENDING`, `MAX_AMOUNT`, `MAX_GOAL` in `components/ui.tsx`).
- Shared logic and UI live in `core`/`ui`; platform-only features (card notification listener, widgets) go in `androidApp`/`iosApp`.
- iOS targets build only on macOS (`-Pios`).
- Never commit secrets or connection info: `.env*`, keystores, `local.properties`, `google-services.json`, `.vercel/`, Supabase keys/URL, real emails. Only the anon key goes in the app; never the service_role key.

## Status
- Done: web app, Supabase + Google login, Vercel deploy, monorepo, mobile scaffold + calc port (tests pass, debug and signed release APK build), public repo with secret checks and versioning (v1.0.0), new design system applied to the web app, migrations 002-025 run in production.
- Paydays differ per person (`payday_a`/`payday_b`, read via `paydayOf`; the old shared `payday` is only a fallback). `paydayDate` moves a payday on a weekend or public holiday to the business day before only when `holidayShiftOf` (`payday_holiday_a/b`, default true; `businessDayOnOrBefore`, same in `Calc.kt`); with it off the payday stays on the exact date. The holiday table (2025–2029, incl. substitute and election days) lives in `lib/holidays.ts` and core `calc/Holidays.kt`; add new temporary holidays to both (`holidays.test.mjs` compares them). Transfers are grouped by the payer's payday on the check page.
- Home-screen widgets (Glance, `androidApp/.../widget/`, eight kinds, two per size; the list is `WIDGET_RECEIVERS`): the web posts a summary (`widgetCalendar` in `lib/calendar.ts` + `widgetExtra` in `lib/widget.ts` → `{"type":"calendar"}`), parsed in `core` `calendar/`. A Glance container silently drops children after the 10th; `WidgetRenderTest` draws every widget and fails on clipped text.
- Local phone reminders (`androidApp/.../remind/`): the web posts the next 35 days (`lib/reminders.ts` → `{"type":"reminders"}`); what to show and when is decided in `core` `remind/Reminder.kt`; one inexact alarm at a time, rescheduled on boot/update/time change. Theme choice (`lib/theme.ts`, tokens `dark` values) also drives the system bars and the widget.
- Wedding prep (`lib/wedding.ts`, `components/wedding/`, `migrations/031`, off until run): a second view on 플랜/체크. A payment moved from the ledger keeps its `spendings` row and is linked by `wedding_payments.spending_id`; `useData().data.spendings` leaves linked rows out, `latest()` has all rows. Wedding card payments count only in card bills (`cardBills`: totals = real money, any budget or settlement figure = living part only). Every item keeps one rest row `r:<item id>` with `amount` null (if it is missing, `itemView` still counts the rest as unpaid).
- Pending: card-notification auto-logging (collect samples → parser → save with `review`), server push (Firebase + Edge Function); Play Console internal testing.
