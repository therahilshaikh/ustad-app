// Destructive fresh start: reset.sql + schema.sql in ONE transaction, rolled back on any error.
// Usage: DATABASE_URL=... node reset-db.js --destroy-all-app-data
// Never drops schema public, extensions or neon_auth. Never prints the connection string.
const fs = require('fs');
const path = require('path');

const CONFIRM_FLAG = '--destroy-all-app-data';
const readSql = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

// Names reset.sql drops (with cascade). Anything outside this set that depends on them would be
// dropped too, so the preflight refuses to run if such a dependency exists.
function droppedNames(resetSql) {
  const pick = (kind) => [...resetSql.matchAll(new RegExp(`^drop ${kind} if exists (\\w+)`, 'gmi'))].map((m) => m[1]);
  return { relations: [...pick('table'), ...pick('view')], functions: pick('function') };
}

// Normal ('n') dependencies on app objects from objects that are not themselves app-owned.
// Auto/internal dependencies (indexes, owned sequences, row types) go with their owner anyway.
const EXTERNAL_DEPENDENTS = `
  with app as (
    select 'pg_class'::regclass as cls, c.oid from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relname = any($1)
    union all
    select 'pg_proc'::regclass, p.oid from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any($2)
  ), dep as (
    select d.classid, d.objid,
           case d.classid
             when 'pg_rewrite'::regclass    then (select ev_class from pg_rewrite where oid = d.objid)
             when 'pg_constraint'::regclass then (select nullif(conrelid, 0) from pg_constraint where oid = d.objid)
             when 'pg_policy'::regclass     then (select polrelid from pg_policy where oid = d.objid)
             when 'pg_trigger'::regclass    then (select tgrelid from pg_trigger where oid = d.objid)
             when 'pg_attrdef'::regclass    then (select adrelid from pg_attrdef where oid = d.objid)
             when 'pg_class'::regclass      then d.objid
           end as owner_rel
      from pg_depend d join app on d.refclassid = app.cls and d.refobjid = app.oid
     where d.deptype = 'n'
  )
  select distinct (pg_identify_object(dep.classid, dep.objid, 0)).type as type,
                  (pg_identify_object(dep.classid, dep.objid, 0)).identity as identity
    from dep
   where not exists (select 1 from app where app.cls = 'pg_class'::regclass and app.oid = dep.owner_rel)
     and not exists (select 1 from app where app.cls = dep.classid and app.oid = dep.objid)
   order by 1, 2`;

const VALIDATE = `
  select to_regclass('public.admin_grants') is not null as admin_grants,
         to_regprocedure('public.my_workspaces()') is not null as my_workspaces,
         to_regprocedure('public.ensure_profile(text, text)') is not null as ensure_profile,
         to_regprocedure('public.is_admin()') is not null as is_admin,
         to_regprocedure('public.current_uid()') is not null as current_uid,
         to_regprocedure('public.set_my_role(text)') is null as no_set_my_role,
         not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'profiles'
                        and column_name = 'role') as no_profiles_role,
         (select count(*) from profiles) = 0 as profiles_empty`;

// client: anything with query(sql, args) -> { rows }. Returns a summary; throws on refusal/failure.
async function resetDatabase(client, opts = {}) {
  const resetSql = opts.resetSql ?? readSql('reset.sql');
  const schemaSql = opts.schemaSql ?? readSql('schema.sql');
  if (/drop\s+schema/i.test(resetSql)) throw new Error('refusing: reset.sql must not drop a schema');
  const { relations, functions } = droppedNames(resetSql);

  await client.query('begin');
  try {
    const ext = (await client.query(EXTERNAL_DEPENDENTS, [relations, functions])).rows;
    if (ext.length) {
      const list = ext.map((r) => `${r.type} ${r.identity}`).join('; ');
      throw new Error(`refusing: cascade would also drop non-app objects: ${list}`);
    }
    await client.query(resetSql);
    await client.query(schemaSql);
    const v = (await client.query(VALIDATE)).rows[0];
    const bad = Object.keys(v).filter((k) => v[k] !== true);
    if (bad.length) throw new Error(`refusing: post-schema validation failed: ${bad.join(', ')}`);
    await client.query('commit');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  }
  // Only after a successful commit: ask a PostgREST-style Data API to reload its schema cache.
  // Harmless if nothing listens on the channel.
  if (opts.notify !== false) await client.query(`notify pgrst, 'reload schema'`);
  return { ok: true };
}

module.exports = { resetDatabase, droppedNames, CONFIRM_FLAG };

if (require.main === module) {
  (async () => {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set; no connection attempted');
    if (!process.argv.includes(CONFIRM_FLAG)) throw new Error(`refusing: pass ${CONFIRM_FLAG} (deletes ALL app data)`);
    const { Client } = require('pg');
    const c = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
    await c.connect();
    try {
      await resetDatabase(c);
      console.log('reset + schema committed; schema reload requested (notify pgrst)');
    } finally {
      await c.end();
    }
  })().catch((e) => {
    // pg connection errors can contain host details; show the code for those.
    console.error(/^(refusing|DATABASE_URL)/.test(e.message) ? e.message : `reset failed, rolled back (${e.code || e.message})`);
    process.exitCode = 1;
  });
}
