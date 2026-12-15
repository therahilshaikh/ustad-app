// Isolated in-memory Postgres (PGlite) for test.js. Never touches a hosted database.
// Stands in for Neon pieces PGlite lacks: the authenticated role and pg_session_jwt's auth.user_id().
const fs = require('fs');
const path = require('path');

module.exports = async function localClient() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role authenticated nologin;
                 create schema auth;
                 create function auth.user_id() returns text language sql stable as
                   $$ select nullif(current_setting('request.jwt.claims', true), '')::json->>'sub' $$;`);
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/^create extension if not exists pg_session_jwt.*$/m, '');
  await db.exec(schema);
  return {
    connect: async () => {},
    end: () => db.close(),
    query: async (sql, args) => {
      if (args && args.length) return db.query(sql, args);
      const res = await db.exec(sql);
      return res[res.length - 1] ?? { rows: [] };
    },
  };
};
