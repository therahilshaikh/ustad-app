1. In Neon console, enable Neon Auth and the Data API for the project (this creates the `authenticated` role and `pg_session_jwt`).
2. Open SQL Editor, paste all of `schema.sql`, click Run. It is safe to run again after changes.
3. Sign in once in the app with your Google account so your profile row exists.
4. Make yourself admin: `UPDATE profiles SET role='admin' WHERE id = (SELECT id FROM profiles WHERE name = 'Your Name');` (or `WHERE id = '<auth user id>'`).
5. Writes go only through `/rpc/*` functions; tables are read-only for clients (RLS filters rows).
