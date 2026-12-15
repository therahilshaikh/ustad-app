// Read-only catalog diagnostics. Never prints credentials, tokens or personal rows.
const { Client } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL was not injected; no connection attempted');
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const functions = await client.query(`
      select n.nspname as schema, p.proname as name,
             pg_get_function_identity_arguments(p.oid) as arguments,
             p.prosecdef as security_definer,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
             pg_get_functiondef(p.oid) as definition
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'public' and p.proname in
             ('my_workspace', 'my_workspaces', 'current_uid', 'is_admin', 'ensure_profile'))
         or (n.nspname = 'auth' and p.proname = 'user_id')
      order by n.nspname, p.proname`);
    const schema = await client.query(`
      select current_database() as database,
             to_regclass('public.admin_grants') is not null as has_admin_grants,
             exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'profiles'
                 and column_name = 'role') as has_legacy_role,
             exists (select 1 from pg_extension where extname = 'pg_session_jwt') as has_pg_session_jwt,
             to_regprocedure('auth.user_id()') is not null as has_auth_user_id,
             exists (select 1 from pg_namespace where nspname = 'neon_auth') as has_neon_auth,
             coalesce((select pg_get_functiondef(p.oid) like '%auth.user_id()%'
                         from pg_proc p where p.oid = to_regprocedure('public.current_uid()')), false)
               as current_uid_uses_auth_user_id`);
    console.log(JSON.stringify({ schema: schema.rows, functions: functions.rows }, null, 2));
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
  }
}

main().catch((error) => {
  // Connection exceptions may contain endpoint details; expose only the error code.
  console.error(error.message?.startsWith('DATABASE_URL') ? error.message : `Catalog check failed (${error.code || 'unknown'})`);
  process.exitCode = 1;
});
