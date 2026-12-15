// Read-only: what happened after login? Usage: DATABASE_URL=... node diag-after-login.js
const { Client } = require('pg');
const API = 'https://ep-icy-feather-be44t4h4.apirest.c-9.us-east-2.aws.neon.tech/neondb/rest/v1';

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const q = async (label, sql) => {
    try { console.log(label, JSON.stringify((await c.query(sql)).rows)); } catch (e) { console.log(label, 'ERR', e.message); }
  };
  await q('auth users:', `select id, email, "createdAt" from neon_auth."user" order by "createdAt" desc limit 3`);
  await q('auth sessions:', `select "userId", "expiresAt", "createdAt" from neon_auth.session order by "createdAt" desc limit 3`);
  await q('app profiles:', `select id, name, created_at, exists (select 1 from public.admin_grants g where g.user_id = profiles.id) is_admin from public.profiles`);
  await q('grants on ensure_profile:', `select grantee, privilege_type from information_schema.routine_privileges where routine_schema='public' and routine_name='ensure_profile'`);
  await q('roles:', `select rolname from pg_roles where rolname in ('authenticated','anonymous','authenticator')`);
  await q('pg_session_jwt ver:', `select extversion from pg_extension where extname='pg_session_jwt'`);
  await c.end();

  const probe = async (label, path, init = {}) => {
    try {
      const r = await fetch(API + path, init);
      console.log(label, r.status, (await r.text()).slice(0, 300));
    } catch (e) { console.log(label, 'ERR', e.cause?.code || e.message); }
  };
  await probe('GET skill_rates (no jwt):', '/skill_rates?limit=1');
  await probe('POST rpc/ensure_profile (no jwt):', '/rpc/ensure_profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  await probe('POST rpc/ensure_profile (bad jwt):', '/rpc/ensure_profile', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer a.b.c' }, body: '{}' });
})();
