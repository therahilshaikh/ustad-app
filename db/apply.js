// Usage: DATABASE_URL=... node apply.js [file.sql]
const { Client } = require('pg');
const fs = require('fs');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query(fs.readFileSync(process.argv[2] || 'schema.sql', 'utf8'));
    console.log('schema applied');
  } catch (e) {
    console.error('ERROR:', e.message, e.position ? `at char ${e.position}` : '');
    process.exitCode = 1;
  } finally {
    await c.end();
  }
})();
