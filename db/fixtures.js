// Test fixtures linked to real, approved Google sign-ins. Never creates profiles, auth users or Aadhaar.
// Usage: node fixtures.js <map.json>                      print SQL only (default, no connection)
//        FIXTURE_TARGET=isolated DATABASE_URL=postgres://...@localhost/... node fixtures.js <map.json> --apply
// map.json: see fixtures.map.example.json. Each user must already have signed in (profiles row);
// approve_worker also needs a labour_profiles row the user created through the app.
const fs = require('fs');

const mapPath = process.argv[2];
const apply = process.argv.includes('--apply');
if (!mapPath) { console.error('usage: node fixtures.js <map.json> [--apply]'); process.exit(2); }
const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
const users = map.users ?? [];

for (const u of users) {
  if (typeof u.auth_user_id !== 'string' || !u.auth_user_id || /[<>]/.test(u.auth_user_id)) {
    console.error(`refusing placeholder or empty auth_user_id: ${JSON.stringify(u.auth_user_id)}`);
    process.exit(2);
  }
}

// Every statement is parameterized; values never get spliced into SQL text.
const steps = [];
for (const u of users) {
  const id = u.auth_user_id;
  steps.push({ need: 'profile', id });
  if (u.grant_admin) steps.push({ sql: `insert into admin_grants (user_id, granted_by, note) values ($1, $2, 'fixture')
                                        on conflict (user_id) do nothing`, args: [id, map.granted_by ?? 'fixtures.js'] });
  if (u.approve_worker) {
    steps.push({ need: 'labour', id });
    steps.push({ sql: `update labour_profiles set status = 'approved', approved_at = now() where user_id = $1`, args: [id] });
  }
  for (const a of u.addresses ?? []) {
    steps.push({ sql: `insert into saved_addresses (user_id, label, kind, address_line, landmark, lat, lng)
                       select $1, $2, $3, $4, $5, $6, $7
                        where not exists (select 1 from saved_addresses where user_id = $1 and label = $2)`,
                 args: [id, a.label, a.kind ?? 'other', a.address_line, a.landmark ?? null, a.lat, a.lng] });
  }
}

if (!apply) {
  for (const s of steps) console.log(s.sql ? `${s.sql.replace(/\s+/g, ' ')};  -- ${JSON.stringify(s.args)}` : `-- require ${s.need}: ${s.id}`);
  console.log('-- dry run; nothing executed');
  return;
}

const url = process.env.DATABASE_URL ?? '';
let host = '';
try { host = new URL(url).hostname; } catch { /* checked below */ }
if (process.env.FIXTURE_TARGET !== 'isolated' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error('refusing --apply: needs FIXTURE_TARGET=isolated and a localhost DATABASE_URL (never a hosted DB)');
  process.exit(2);
}

(async () => {
  const { Client } = require('pg');
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    await c.query('begin');
    for (const s of steps) {
      if (s.need) {
        const table = s.need === 'profile' ? 'profiles where id' : 'labour_profiles where user_id';
        const { rowCount } = await c.query(`select 1 from ${table} = $1`, [s.id]);
        if (!rowCount) throw new Error(`${s.need} missing for ${s.id}: sign in${s.need === 'labour' ? ' and register as worker' : ''} through the app first`);
      } else {
        await c.query(s.sql, s.args);
      }
    }
    await c.query('commit');
    console.log(`applied ${steps.length} steps`);
  } catch (e) {
    await c.query('rollback');
    console.error('rolled back:', e.message);
    process.exitCode = 1;
  } finally {
    await c.end();
  }
})();
