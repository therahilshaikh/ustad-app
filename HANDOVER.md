# Ustad App — Handover

Single-source status, decisions and next steps for the Ustad bakery-staffing app. Last updated 2026-12-15 (IST).

> This file records what exists, what works, what is unverified and what remains to do. It does not substitute for `app/DESIGN.md`, `docs/workspace-contract.md` or the SQL files in `db/`. Do not treat anything here as visually verified unless a device screenshot is attached.

---

## 1. Product scope

- Single Android app for bakery owners and daily workers. No web, no custom server.
- Three workspaces in one app: customer (book workers), worker (receive jobs), admin (approve workers, see bookings, manage rates and settings).
- Primary cities: India; initial test city Pune. Default booking radius 5 km, customer-adjustable 1–50 km.
- Hindi-first interface with English toggle; no emoji, icons and flat illustrations only.

## 2. Repository layout

```
c:\dev\ustad-app\
├── app\                 Expo SDK 58 Android app (TypeScript, expo-router)
│   ├── app\             Route screens (login, onboarding, user, labour, admin, settings, auth)
│   ├── src\
│   │   ├── components\  Reusable primitives (BigButton, IconCard, StatusChip, Layout, …)
│   │   ├── lib\         auth, api, workspace, authCore, workspaceCore, apiErrorCore, push, i18n, geo, skills
│   │   ├── screens\     WorkspaceGate, Header
│   │   └── theme.ts     Design tokens
│   ├── assets\          App icon and splash (chef hat + bread, orange #C45100)
│   ├── app.config.ts    Expo config (scheme, package, plugins, fonts)
│   └── eslint.config.js
├── db\                  Neon Postgres schema v3 and runners
│   ├── schema.sql       Fresh-create schema (CREATE only, no ALTER)
│   ├── reset.sql        Drops every app object (keeps neon_auth and extensions)
│   ├── reset-db.js      Atomic, fail-closed runner (preflight + transaction + post-checks)
│   ├── apply.js         Applies a single .sql file
│   ├── test.js          Full test suite (local PGlite or hosted via DATABASE_URL)
│   ├── reset-test.js    Reset-runner tests on PGlite
│   ├── local-pg.js      In-memory PGlite factory (mocks auth.user_id())
│   ├── fixtures.js      Parameterised fixture SQL (dry-run by default)
│   └── check-workspace-schema.cjs   Read-only diagnostics for hosted DB
├── docs\
│   └── workspace-contract.md  Server capabilities + app rules
├── web-callback\        Cloudflare-hosted OAuth landing + /privacy, /terms
├── .github\workflows\build-apk.yml  Cached APK build
└── .cortex\plans\       Approved implementation plans
```

## 3. Current state (commit `5a577b6`)

| Area | Status | Evidence |
| --- | --- | --- |
| Schema v3 on hosted Neon | ✅ Deployed | User confirmed `my_workspaces()` and `admin_grants` exist. |
| App source | ✅ On `main` | Commit `5a577b6`. |
| APK rebuild from `main` | ⏳ Pending | Must be rebuilt after each commit; old APK still references `profiles.role` |
| On-device Google login | ❌ Failing | Screen shows "Login pehchana nahi gaya" (classifier output for `P0001 not signed in`). |
| On-device visual review | ❌ Not done | No emulator or device available to the build pipeline. |
| Test accounts seeded | ❌ Not done | Fixture runner refuses without isolated target + account map. |

Local checks that pass today (14 apiErrorCore/authCore/workspaceCore tests, lint, TypeScript, PGlite DB suite, reset-runner suite, Expo config) do **not** exercise real Neon Auth.

## 4. Known login issue

`Login pehchana nahi gaya.` is the classifier output for Postgres `P0001` with message `not signed in`. The database function raising it is:

```
db/schema.sql: current_uid() returns auth.user_id();
                ensure_profile() raises 'not signed in' when current_uid() is null.
```

`auth.user_id()` comes from the `pg_session_jwt` extension. With PostgREST (Neon Data API) it reads `request.jwt.claims` → `sub`. Returning `NULL` means Neon's Data API did not inject the claim into the request. Known causes to investigate in order:

1. `pg_session_jwt` is installed but its JWKS is not configured for this project. Neon docs describe calling `auth.init('<JWKS url>')` at setup; the schema only runs `create extension if not exists pg_session_jwt;` and assumes Neon Auth has already registered its JWKS when the Data API was enabled. Not verified against the live project.
2. The Authorization header reaches `/get-session` but not `/rpc/*`. The app sends `Authorization: Bearer <JWT>` on every RPC in `app/src/lib/api.ts:req()`. Confirm from Neon logs that the header is received.
3. Token decode issue (wrong audience/issuer/algorithm) — the Data API silently drops the claim if JWT verification fails. The JWT currently stored is the `set-auth-jwt` header value returned by `/get-session`. Requires a signed-request trace against the Data API, which this environment could not run.

The existing 115 local tests mock `auth.user_id()` with a SQL stand-in that reads `request.jwt.claims` set via `set_config`. They cannot catch a missing JWKS or a verification failure.

**Not yet established:** which of the three causes is the real one. Nothing in the code should be changed before we see what Neon returns for one authenticated request.

### Suggested next diagnostic (Neon SQL editor)

```sql
-- Confirm the extension exists
select extname, extversion from pg_extension where extname = 'pg_session_jwt';
-- Confirm the helper
select pg_get_functiondef(to_regprocedure('auth.user_id()'));
-- Look for any JWKS record (table name depends on Neon's install)
select n.nspname, c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('auth', 'neon_auth') and c.relkind = 'r';
```

### Anonymous request probe (no credentials)

```bash
curl -i -X POST https://ep-icy-feather-be44t4h4.apirest.c-9.us-east-2.aws.neon.tech/neondb/rest/v1/rpc/my_workspaces \
  -H 'Content-Type: application/json' -H 'Accept: application/json' -d '{}'
```

Expected: `401` with `PGRST302`. Confirms the Data API expects authentication. Then repeat with `-H "Authorization: Bearer <JWT from app>"`. If the second call also returns `P0001 not signed in`, the JWT reaches the API but the claim is being dropped before Postgres. Share the response without the token.

## 5. Delivered changes (summary)

Each commit on `main` after the redesign started:

- `fcc2da2` — `ustad://auth` route to finish browser login.
- `af03cf3` — Auth follows Neon SDK (`/get-session` + `set-auth-jwt`), native Google picker removed.
- `1ff7c43` — Retry with Neon cold-start; show real error on start screen.
- `e6bac31` — Redesign with secure workspace switching (admin via `admin_grants`).
- `5a577b6` — Error classification (missing_schema / unauthenticated / denied / service / unknown) + atomic schema reset runner.

Design system: `#000000` ink, `#545454` muted, `#F3F3F3` surface, `#C45100` accent, `#B3261E` error, Noto Sans with system fallback, 8 px grid, 16 px body, 56 px primary buttons. See `app/DESIGN.md`.

Permission model: `profiles.role` removed. Admin only via rows in `admin_grants`, inserted in SQL; no client path grants admin. Workspaces come from `my_workspaces()`. See `docs/workspace-contract.md`.

Retry safety: only reads and a few named RPCs (`my_workspaces`, `ensure_profile`, `push_targets`, `my_jobs_summary`) are retried; mutation RPCs never auto-replay.

OAuth safety: one in-flight verifier exchange shared between the WebBrowser result and the `ustad://auth` route; sign-out invalidates in-flight logins. Tested in `app/src/lib/authCore.test.mjs`.

## 6. Remaining work

### P0 — blocks launch

1. Resolve `auth.user_id()` returning `NULL` on the Data API (see section 4).
2. Visual QA on a real device for customer, worker and admin workspaces, both languages, large text and keyboard-open states.
3. Run `cortex secret store` fresh and confirm the stored key is injectable before relying on automated hosted-DB commands.
4. Grant the first admin by hand after a successful signed-in test:
   ```sql
   insert into admin_grants (user_id, granted_by, note)
   values ('<auth user id>', 'owner', 'bootstrap admin');
   ```
5. Decide whether to keep the Snowflake/CoCo commit-message footer; main-branch commits from this session include it except the amended `e6bac31`.

### P1 — before sharing with real customers and workers

- Seed test fixtures for admin, customer and worker using **real** Neon Auth user IDs (map file at `db/fixtures.map.example.json`).
- Add worker fixture flow that can create a `pending` worker without going through the registration screen (requires explicit allow-list).
- CI build currently writes the app icon correctly but has not been run end-to-end to produce a signed APK; verify EAS build.
- Finish mapping Neon Auth session refresh path. Current code refreshes `/get-session` on expiry; not tested with a stale JWT.
- Add push-notification smoke test on a real device.

### P2 — later

- Replace the shortened worker two-tab layout (Jobs / Account) with Home/Jobs/Account if telemetry shows users looking for a separate landing tab.
- Add a web admin console; current admin screens in the mobile app cover approvals, flagged workers, bookings and rates.
- Internationalisation beyond Hindi/English.

## 7. Operational commands

### Database (Neon SQL editor or `apply.js`)

- Reset + create fresh schema: paste `db/reset.sql`, then `db/schema.sql`.
- Prefer the runner if a real `DATABASE_URL` is available locally:
  ```
  DATABASE_URL=postgresql://... node db/reset-db.js --destroy-all-app-data
  ```
  Runner refuses without the flag and rolls back on any error.
- Diagnostics (read-only):
  ```
  DATABASE_URL=postgresql://... node db/check-workspace-schema.cjs
  ```

### App

```
cd app
npx expo install
npx expo lint
npx tsc --noEmit
node --test src/lib/apiErrorCore.test.mjs src/lib/authCore.test.mjs src/lib/workspaceCore.test.mjs
npx expo config --type prebuild
npx expo export --platform android
```

### Build and install the APK

CI workflow `.github/workflows/build-apk.yml` runs on every push to `main`. After a push:

1. Wait for the workflow to produce an APK artifact.
2. Download and sideload on the device.
3. Sign out in the old app before installing the new one when the schema version changed.

### Git

```
git checkout main
git pull
git push
```

Authoring identity used this session: `therahilshaikh <therahilshaikh@users.noreply.github.com>`.

## 8. Risks and notes

- **Credential injection into this tool is unreliable.** `secret_env` and inline `$env:` both failed for the DATABASE_URL at various points. Hosted-DB diagnostics may need to be run by the user.
- **Local tests mock identity.** Treat them as behavioural coverage for pure logic only; real OAuth, Data API JWT verification and push delivery are not covered.
- **Old APKs break the schema.** After `reset.sql` + `schema.sql`, any installation that still references `profiles.role` will fail with `42703` until it is rebuilt from `main`.
- **Pronto case study** lives at `docs/pronto-case-study.md`; most third-party sources were blocked, so figures attributed to Pronto are unverified.

## 9. People and accounts

- GitHub: `therahilshaikh/ustad-app` (branch `main`).
- Neon project endpoint: `ep-icy-feather-be44t4h4.c-9.us-east-2.aws.neon.tech` (database `neondb`).
- Neon Auth OAuth trusted domain: `https://ustad.dpdns.org` (hosts the auth bounce page).
- Cloudflare-hosted landing: `https://ustad.dpdns.org/` with `/privacy` and `/terms`.
- Google OAuth web client ID: `1069585209742-8iqcgoe8h41r018vp6tiqogi4e9sqkkd.apps.googleusercontent.com`. Secret is **not** stored here.

Never paste the Neon connection string, Google client secret or JWTs into chat, source files or commit messages.

## 10. Where to look when something breaks

| Symptom | First check |
| --- | --- |
| Red error screen at startup with code `404 PGRST202` | Schema mismatch: `db/schema.sql` not applied. Rerun `reset.sql` + `schema.sql`. |
| Red error screen with code `400 P0001` and message "Login pehchana nahi gaya." | `auth.user_id()` returning null. See section 4. |
| Red error screen with code `403` or `42501` | RLS policy denial. Confirm the user's profile exists and the RPC matches the current schema. |
| "Access denied" on a workspace tab | Workspace list fetch failed. Check `/rpc/my_workspaces` returns the expected JSON (see `docs/workspace-contract.md`). |
| Map blank | Not a real map outage: OpenFreeMap tiles load via MapLibre. Check network and `EXPO_PUBLIC_*` env. |
| Push not received | Token not saved: ensure `save_push_token` succeeded after login. Confirm Expo project ID in app config. |
