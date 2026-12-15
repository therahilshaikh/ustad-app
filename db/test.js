// Usage: DATABASE_URL=... node test.js   (everything is rolled back)
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const q = async (sql, args) => (await c.query(sql, args)).rows;
  let ok = true;
  const check = (name, cond, extra) => {
    if (!cond) ok = false;
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`, extra ?? '');
  };
  try {
    await c.query('begin');
    await q(`insert into profiles (id, name, phone, role) values
               ('t_cust', 'Test Customer', '9000000000', 'user'),
               ('t_near', 'Near Bhatti',   '9111111111', 'labour'),
               ('t_far',  'Far Bhatti',    '9222222222', 'labour')`);
    // customer at (26.85, 80.95); near ~1.1 km, far ~11 km
    await q(`insert into labour_profiles (user_id, aadhaar_last4, aadhaar_hash, skills, lat, lng, status) values
               ('t_near', '1111', 't_h1', '{bhatti}', 26.86, 80.95, 'approved'),
               ('t_far',  '2222', 't_h2', '{bhatti}', 26.95, 80.95, 'approved')`);
    const [{ mon }] = await q(`select (current_date + ((8 - extract(dow from current_date)::int) % 7 + 7) % 7
                                       + case when extract(dow from current_date) = 1 then 7 else 0 end)::date::text mon`);
    console.log('work Monday:', mon);
    // near: only a night slot Mon 22:00-06:00 ('Raat'); far: night + day slot on Monday
    await q(`insert into labour_slots (user_id, weekday, start_time, end_time) values
               ('t_near', 1, '22:00', '06:00'),
               ('t_far',  1, '22:00', '06:00'),
               ('t_far',  1, '09:00', '17:00')`);

    // Is auth.user_id() driven by request.jwt.claims?
    await q(`select set_config('request.jwt.claims', '{"sub":"t_cust"}', true)`);
    let viaRpc = false;
    try {
      await c.query('savepoint s');
      const [{ uid }] = await q('select auth.user_id() uid');
      viaRpc = uid === 't_cust';
      console.log('auth.user_id() from request.jwt.claims =', uid);
    } catch (e) {
      console.log('auth.user_id() via request.jwt.claims failed:', e.message);
      await c.query('rollback to savepoint s');
    }
    console.log('testing via', viaRpc ? 'create_booking RPC' : 'assign_booking helper');

    const book = async (date, s, e) => {
      let r;
      if (viaRpc) {
        r = await q(`select * from create_booking('bhatti', $1, $2, $3, 26.85, 80.95, 'test', null)`, [date, s, e]);
      } else {
        const [{ id }] = await q(`insert into bookings (user_id, skill, work_date, start_time, end_time, lat, lng)
                                  values ('t_cust', 'bhatti', $1, $2, $3, 26.85, 80.95) returning id`, [date, s, e]);
        r = await q('select * from assign_booking($1)', [id]);
      }
      const b = r[0];
      console.log(`  ${date} ${s}-${e} -> ${b.status} ${b.labour_id ?? '-'} ${b.distance_km ?? ''}`);
      return b;
    };

    const b1 = await book(mon, '23:00', '05:00');
    check('night request Mon 23-05 -> nearest (t_near)', b1.labour_id === 't_near');
    const b2 = await book(mon, '22:30', '02:00');
    check('overlapping night request -> t_near busy, gets t_far', b2.labour_id === 't_far');
    await q(`update bookings set status = 'cancelled' where id = $1`, [b2.id]);
    const [{ tue }] = await q(`select ($1::date + 1)::text tue`, [mon]);
    const b3 = await book(tue, '04:00', '06:00');
    check('Tue 04-06 (in Mon overnight slot, overlaps b1 next day) -> t_far', b3.labour_id === 't_far');
    const b4 = await book(tue, '05:00', '07:00');
    check('Tue 05-07 exceeds every slot -> no_match', b4.status === 'no_match');
    const b5 = await book(mon, '10:00', '12:00');
    check('day request Mon 10-12 -> only t_far has day slot', b5.labour_id === 't_far');

    const v = await q(`select id, labour_name, labour_phone, user_name from bookings_view where id = $1`, [b1.id]);
    check('bookings_view shows names', v[0].labour_name === 'Near Bhatti' && v[0].user_name === 'Test Customer', v[0]);
  } catch (e) {
    ok = false;
    console.error('ERROR:', e.message);
  } finally {
    await c.query('rollback');
    await c.end();
    console.log(ok ? 'ALL PASS (rolled back)' : 'FAILURES (rolled back)');
    process.exitCode = ok ? 0 : 1;
  }
})();
