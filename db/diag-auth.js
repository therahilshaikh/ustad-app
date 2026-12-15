// Read-only diagnostics for Neon Auth setup. Usage: DATABASE_URL=... node diag-auth.js
// Prints config with anything secret-looking masked, then probes the live auth endpoints.
const { Client } = require('pg');

const AUTH = 'https://ep-icy-feather-be44t4h4.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth';
const ORIGIN = 'https://ustad.dpdns.org';
const mask = (s) => s.replace(/("?(secret|client_secret|clientSecret|private_key|password)"?\s*[:=]\s*)"[^"]*"/gi, '$1"***"');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query('select * from neon_auth.project_config');
  console.log('== neon_auth.project_config rows:', r.rows.length);
  for (const row of r.rows) {
    for (const [k, v] of Object.entries(row)) {
      const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      console.log(`  ${k}: ${mask(s).slice(0, 800)}`);
    }
  }
  for (const t of ['user', 'session', 'account', 'verification', 'jwks']) {
    const n = await c.query(`select count(*) n from neon_auth."${t}"`);
    console.log(`  ${t}: ${n.rows[0].n} rows`);
  }
  await c.end();

  console.log('\n== live probes');
  const probe = async (label, url, init) => {
    try {
      const res = await fetch(url, init);
      const text = await res.text();
      const hdr = ['set-cookie', 'set-auth-token', 'set-auth-jwt', 'location', 'access-control-allow-origin']
        .map((h) => [h, res.headers.get(h)]).filter(([, v]) => v).map(([h, v]) => `${h}=${String(v).slice(0, 120)}`);
      console.log(`${label}: ${res.status} headers[${hdr.join(' | ')}]\n  body: ${text.slice(0, 500)}`);
      return text;
    } catch (e) {
      console.log(`${label}: ERROR ${e.cause?.code || e.message}`);
    }
  };
  const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify(body) });
  await probe('browser flow (callback root)', `${AUTH}/sign-in/social`, post({ provider: 'google', callbackURL: `${ORIGIN}/`, disableRedirect: true }));
  await probe('native flow (fake idToken)', `${AUTH}/sign-in/social`, post({ provider: 'google', idToken: { token: 'x.y.z' } }));
  await probe('untrusted callback', `${AUTH}/sign-in/social`, post({ provider: 'google', callbackURL: 'https://evil.example/', disableRedirect: true }));
  await probe('get-session (no auth)', `${AUTH}/get-session`, { headers: { Origin: ORIGIN } });
  await probe('jwks', `${AUTH}/.well-known/jwks.json`, {});
})().catch((e) => console.log('ERR', e.message));
