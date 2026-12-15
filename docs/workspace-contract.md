# Workspace contract (schema v3)

The server decides what a signed-in account may do. The app decides which allowed workspace is open.

## Capabilities (server state)

| Workspace | Who gets it | Source of truth |
| --- | --- | --- |
| `customer` | Every signed-in account with a profile | `profiles` row (`ensure_profile`) |
| `worker` | Account that called `register_labour` | `labour_profiles.status`; only `approved` and not `flagged` is ever assigned jobs |
| `admin` | Only accounts the database owner granted by hand | `admin_grants` row |

- `profiles.role` and `set_my_role` are gone. No RPC, table grant or app screen can create an admin.
- Grant admin (database owner, SQL editor, real signed-in account only):
  `insert into admin_grants (user_id, granted_by, note) values ('<auth user id>', '<who>', '<why>');`
  Revoke: `delete from admin_grants where user_id = '<auth user id>';`
- Worker registration keeps the customer workspace. `register_labour` no longer touches any role and resets the worker to `pending`.
- Ownership/privacy is unchanged: RLS on every table, writes only through RPCs, phones only after accept, OTP only to owner/admin. `is_admin()` now reads `admin_grants`.

## RPCs for the app

`POST /rpc/my_workspaces` (no args, read-only, safe to retry). Returns json:

```json
{
  "user_id": "<auth user id>",
  "workspaces": [
    { "key": "customer", "status": "available" },
    { "key": "worker", "status": "not_registered | pending | approved | rejected",
      "flagged": false, "can_receive_jobs": false },
    { "key": "admin", "status": "granted" }
  ]
}
```

- `customer` and `worker` entries are always present; `admin` only when granted.
- Raises `not signed in` or `no profile; call ensure_profile first`.
- Open the worker job screens only when `status` is `pending`, `approved` or `rejected`; `not_registered` means show enrolment. `can_receive_jobs` = `approved` and not `flagged`.

Other signatures and return shapes are unchanged from v2 (`ensure_profile` returns the `profiles` row, now without `role`). Read-only reads also available: `select * from admin_grants` returns only your own row (admin sees all).

## App rules (step 3)

1. After sign-in: `ensure_profile`, then `my_workspaces`. Never derive access from local state alone.
2. Remember the last chosen workspace per `user_id` on the device; drop it if `my_workspaces` no longer lists it, and clear it on sign-out or account switch.
3. Route guards and push navigation check the workspace list before opening `/admin/*` or `/labour/*`. Server RPCs still enforce `admin only` / `register as labour first` regardless.
4. Only `my_workspaces` and plain table reads may be auto-retried. Mutation RPCs (`create_booking`, `labour_respond`, `cancel_booking`, ...) have no idempotency key and must not be replayed automatically.

## Fixtures

- `db/fixtures.js <map.json>` prints parameterized SQL (dry run). `--apply` runs only with `FIXTURE_TARGET=isolated` and a `localhost` `DATABASE_URL`, in one transaction.
- The map lists real Neon Auth user ids of approved Google accounts (`fixtures.map.example.json`). Placeholders are refused. The script never creates profiles, auth users or Aadhaar data: users must have signed in, and `approve_worker` needs a worker who registered through the app.
- Development-only empty-state previews belong in the app behind a dev flag and must not call or bypass server checks.

## Testing

- `node test.js --local` runs the full suite against in-memory PGlite (`local-pg.js`), with a stand-in `auth.user_id()` that reads `request.jwt.claims`. 115 checks, including the v3 workspace/admin-grant checks.
- `DATABASE_URL=... node test.js` still works against a real database inside a rolled-back transaction. Do not point it at production.

Untested gaps: real Neon Auth/pg_session_jwt JWT verification and Data API exposure of `my_workspaces`; fixture `--apply` against a real local Postgres (only the guards and dry run were run); applying v3 to the hosted database (v3 has no `role` column, so the current app breaks until step 3 ships, and the existing admin must be re-granted via `admin_grants` after reset).
