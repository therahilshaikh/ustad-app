// Local-only test for reset-db.js (in-memory PGlite, see local-pg.js). Usage: node reset-test.js
const fs = require('fs');
const path = require('path');
const { resetDatabase } = require('./reset-db');

const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
  .replace(/^create extension if not exists pg_session_jwt.*$/m, '');

(async () => {
  const c = await require('./local-pg')();
  const q = async (sql, args) => (await c.query(sql, args)).rows;
  let ok = true;
  const check = (name, cond, extra) => {
    if (!cond) ok = false;
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`, extra ?? '');
  };
  const profiles = async () => Number((await q('select count(*)::int as n from profiles'))[0].n);
  const rejects = async (name, fn, pattern) => {
    try { await fn(); check(name, false, '(no error)'); } catch (e) { check(name, pattern.test(e.message), `-> ${e.message}`); }
  };

  try {
    await q(`insert into profiles (id, name) values ('keep_me', 'Existing')`);

    // A non-app view on an app table: cascade would silently drop it, so refuse.
    await q('create schema other');
    await q('create view other.v as select id from public.profiles');
    await rejects('refuses when cascade reaches non-app objects', () => resetDatabase(c, { schemaSql, notify: false }), /non-app objects.*other\.v/);
    check('refusal left data intact', (await profiles()) === 1);
    await q('drop view other.v');

    await rejects('refuses a reset that drops a schema', () =>
      resetDatabase(c, { resetSql: 'drop schema public cascade;', schemaSql, notify: false }), /must not drop a schema/);

    // Broken schema after a successful reset: whole thing must roll back.
    await rejects('schema error aborts', () => resetDatabase(c, { schemaSql: schemaSql + '\nselect no_such_fn();', notify: false }), /no_such_fn/);
    check('rollback kept old data', (await profiles()) === 1);
    check('rollback kept tables', (await q(`select to_regclass('public.bookings') is not null as t`))[0].t === true);

    // Schema that "succeeds" but lacks a required object must also roll back.
    await rejects('validation failure aborts', () =>
      resetDatabase(c, { schemaSql: schemaSql + '\ndrop function my_workspaces();', notify: false }), /validation failed: my_workspaces/);
    check('validation rollback kept old data', (await profiles()) === 1);

    await resetDatabase(c, { schemaSql });
    check('reset committed: data gone', (await profiles()) === 0);
    const fns = await q(`select proname from pg_proc where pronamespace = 'public'::regnamespace
                           and proname = any($1) order by 1`, [['current_uid', 'ensure_profile', 'is_admin', 'my_workspaces']]);
    check('helpers recreated', fns.length === 4, fns.map((r) => r.proname).join(','));
    check('no profiles.role', (await q(`select count(*)::int as n from information_schema.columns
                                        where table_name = 'profiles' and column_name = 'role'`))[0].n === 0);
    check('auth schema untouched', (await q(`select to_regprocedure('auth.user_id()') is not null as t`))[0].t === true);
    check('other schema untouched', (await q(`select count(*)::int as n from pg_namespace where nspname = 'other'`))[0].n === 1);
  } catch (e) {
    check('unexpected error', false, e.message);
  } finally {
    await c.end();
  }
  console.log(ok ? 'ALL PASS' : 'SOME FAILED');
  process.exitCode = ok ? 0 : 1;
})();
