# Ustad DB setup (Neon)

1. In Neon console, enable Neon Auth and the Data API for the project (this creates the `authenticated` role and `pg_session_jwt`).
2. Open SQL Editor. For a fresh setup (or to wipe and rebuild), paste all of `reset.sql` and Run, then paste all of `schema.sql` and Run.
   `reset.sql` deletes all app data. It does not touch extensions or `neon_auth`. `schema.sql` only creates, so it must run on an empty schema (run `reset.sql` first).
3. Sign in once in the app with your Google account so your profile row exists.
4. Make yourself admin (no app path can do this): `insert into admin_grants (user_id, granted_by) values ('<auth user id>', 'owner');`. Workspaces come from `my_workspaces()`; see `../docs/workspace-contract.md`.
5. Writes go only through `/rpc/*` functions. Tables are read-only for clients (RLS filters rows).
   Address book: read own rows from `saved_addresses`; write via `upsert_address` / `delete_address`. Bookings keep their own lat/lng/address snapshot; `address_id` becomes null if the address is deleted.
   Read bookings from `bookings_view`: it has party names, rating, phones (after accept) and the start OTP (customer only). `bookings.start_otp` is not readable directly.
   v2.2: `start_job` with a wrong OTP does not raise; it returns the row still `accepted` with `otp_attempts` + 1 (after 5 it raises `too many attempts`; owner calls `regen_otp`). Push: `save_push_token`, then `push_targets(booking_id)` gives the other party's token. Flagged labour (2 no-shows or 3 labour cancels) is never assigned; admin clears with `admin_set_flag`. Support numbers live in `app_settings` (`admin_set_setting`).

Test (from this folder): `node test.js --local` (isolated in-memory PGlite), or `DATABASE_URL=... node test.js` (all rolled back).
Fixtures for real signed-in accounts: `node fixtures.js map.json` (dry run); see the contract doc.
Apply from CLI: `node apply.js reset.sql` then `node apply.js schema.sql`.

Fresh reset from CLI (preferred, atomic): `DATABASE_URL=... node reset-db.js --destroy-all-app-data`.
- Refuses without `DATABASE_URL` or the flag; never prints the connection string.
- Before dropping, refuses if `cascade` would reach any object that is not an app object (e.g. a view in another schema on `profiles`). Never drops a schema; `neon_auth`, `auth` and extensions are untouched.
- Runs `reset.sql` + `schema.sql` in one transaction, checks `admin_grants`, `my_workspaces()`, `ensure_profile`, `is_admin`, `current_uid` exist and `profiles.role` / `set_my_role` do not, else rolls back everything.
- Only after commit sends `notify pgrst, 'reload schema'` (PostgREST-style schema cache reload; a no-op if nothing listens). If the Data API still serves old columns, reload it from the Neon console.
- Local test: `node reset-test.js` (PGlite only).
Read-only check of a live database: `DATABASE_URL=... node check-workspace-schema.cjs` (function definitions + auth mode flags, no rows).

Old APKs: builds that read `profiles.role` or call `set_my_role` get `42703` / missing-function errors after v3. That is intended: there is no compatibility `role` column or view, and identity is never weakened to keep them working. Install the current app.
