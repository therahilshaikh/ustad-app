// Usage: DATABASE_URL=... node test.js   (everything runs in one transaction and is rolled back)
//        node test.js --local             (isolated in-memory PGlite, see local-pg.js)
const { Client } = require('pg');

(async () => {
  const local = process.argv.includes('--local');
  const c = local ? await require('./local-pg')() : new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const q = async (sql, args) => (await c.query(sql, args)).rows;
  let ok = true;
  const check = (name, cond, extra) => {
    if (!cond) ok = false;
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`, extra ?? '');
  };
  // Act as a signed-in app user: role authenticated + JWT sub, like the Data API does.
  const as = async (uid) => {
    await q('reset role');
    await q('set local role authenticated');  // role first: a role change clears request.jwt.claims
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  };
  const owner = () => q('reset role');
  const rpc1 = async (sql, args) => (await q(sql, args))[0];
  const fails = async (name, sql, args, pattern) => {
    await q('savepoint f');
    try {
      await q(sql, args);
      await q('release savepoint f');
      check(name, false, '(no error)');
    } catch (e) {
      await q('rollback to savepoint f');
      check(name, !pattern || pattern.test(e.message), `-> ${e.message}`);
    }
  };
  const show = (b) => `${b.status} ${b.labour_id ?? '-'} ${b.distance_km ?? ''}`;

  try {
    await q('begin');
    // pg_session_jwt only trusts a real signed JWT, so a plain SQL test cannot impersonate a
    // user through auth.user_id(). Inside this rolled-back transaction, read the sub from
    // request.jwt.claims instead. Everything else (RLS, grants, RPC logic) is the real thing.
    await q(`create or replace function current_uid() returns text
             language sql stable security definer set search_path = public as $$
               select nullif(current_setting('request.jwt.claims', true), '')::json->>'sub' $$`);
    // Customer at (26.85, 80.95). 0.009 deg lat ~ 1 km.
    await q(`insert into profiles (id, name, phone) values
               ('t_a', 'Cust A', '9000000001'),
               ('t_b', 'Cust B', '9000000002'),
               ('t_l3', 'Lab 3km', '9111111103'),
               ('t_l8', 'Lab 8km', '9111111108'),
               ('t_off', 'Lab offline', '9111111100'),
               ('t_short', 'Lab short', '9111111101')`);
    await q(`insert into labour_profiles (user_id, aadhaar_last4, aadhaar_hash, aadhaar_consent_at, skills,
                                          lat, lng, max_travel_km, is_online, status) values
               ('t_l3',    '0003', 't_h3', now(), '{bhatti}', 26.877, 80.95, 10, true,  'approved'),
               ('t_l8',    '0008', 't_h8', now(), '{bhatti}', 26.922, 80.95, 10, true,  'approved'),
               ('t_off',   '0000', 't_h0', now(), '{bhatti}', 26.859, 80.95, 10, false, 'approved'),
               ('t_short', '0001', 't_h1', now(), '{bhatti}', 26.8635, 80.95, 1, true,  'approved')`);
    await q(`insert into labour_slots (user_id, weekday, start_time, end_time)
             select u, d, s::time, e::time
               from unnest(array['t_l3','t_l8','t_off','t_short']) u,
                    (values (1, '09:00', '17:00'), (1, '22:00', '06:00')) v(d, s, e)`);
    const [{ mon, tue }] = await q(`select m::text mon, (m + 1)::text tue from
        (select current_date + coalesce(nullif((8 - extract(dow from current_date)::int) % 7, 0), 7) m) x`);
    console.log('work Monday:', mon, 'dow', (await q('select extract(dow from $1::date) d', [mon]))[0].d);

    await as('t_a');
    check('current_uid() follows request.jwt.claims', (await rpc1('select current_uid() u')).u === 't_a');
    const book = (date, s, e, r) => rpc1(
      `select * from create_booking('bhatti', $1, $2, $3, 26.85, 80.95, 'addr', null, $4)`, [date, s, e, r]);

    // --- radius, max_travel_km, offline
    const b1 = await book(mon, '10:00', '12:00', 5);
    console.log('  b1', show(b1));
    check('radius 5: 3 km worker assigned (offline 1 km and short-travel 1.5 km skipped)',
      b1.status === 'assigned' && b1.labour_id === 't_l3' && Math.abs(b1.distance_km - 3) < 0.1);
    check('rate snapshot + est_amount (200 x 2h)', b1.hourly_rate === 200 && b1.est_amount === 400);
    check('4-digit OTP generated on assign', /^\d{4}$/.test(b1.start_otp || ''));

    await as('t_b');
    let b2 = await book(mon, '10:00', '12:00', 5);
    console.log('  b2', show(b2));
    check('radius 5: 3 km busy, 8 km worker outside radius -> no_match', b2.status === 'no_match');
    b2 = await rpc1('select * from retry_booking($1, 10)', [b2.id]);
    console.log('  b2 retry 10', show(b2));
    check('retry radius 10 -> 8 km worker assigned', b2.labour_id === 't_l8' && b2.radius_km === 10);

    await as('t_short');
    await q(`select set_online(false)`);
    await as('t_l8'); await q(`select set_online(false)`);
    await as('t_b');
    const b9 = await book(mon, '14:00', '15:00', 2);
    console.log('  b9', show(b9));
    check('radius 2: 1 km offline + 1.5 km beyond its max_travel 1 -> no_match', b9.status === 'no_match');
    await as('t_off'); await q('select set_online(true)');
    await as('t_b');
    const b9b = await rpc1('select * from retry_booking($1, null)', [b9.id]);
    check('after set_online(true) the 1 km worker is assigned', b9b.labour_id === 't_off', show(b9b));
    await q('select cancel_booking($1, $2)', [b9.id, 'Plan badal gaya']);
    await as('t_off'); await q('select set_online(false)');
    await as('t_l8'); await q('select set_online(true)');

    // --- overnight: Tue 02-05 lies in Mon 22:00-06:00 slot
    await as('t_a');
    const b3 = await book(tue, '02:00', '05:00', 10);
    console.log('  b3', show(b3));
    check('overnight Tue 02-05 -> nearest free (t_l3) via Mon night slot', b3.labour_id === 't_l3');

    // --- accept timeout
    await owner();
    await q(`update bookings set assigned_at = now() - interval '11 minutes' where id = $1`, [b3.id]);
    await as('t_l3');
    const sum0 = await rpc1('select my_jobs_summary() s');
    console.log('  my_jobs_summary (triggers expiry):', JSON.stringify(sum0.s));
    await owner();
    const b3x = (await q('select * from bookings where id = $1', [b3.id]))[0];
    console.log('  b3 after timeout', show(b3x), b3x.rejected_by);
    check('stale assigned (>10 min) moved to next labour, old one in rejected_by',
      b3x.labour_id === 't_l8' && b3x.rejected_by.includes('t_l3'));
    check('new OTP issued on reassign', /^\d{4}$/.test(b3x.start_otp) );

    // --- RLS / view privacy before accept
    await as('t_a');
    let va = (await q('select * from bookings_view where id = $1', [b1.id]))[0];
    check('owner sees labour name, rating and OTP', va.labour_name === 'Lab 3km' && va.start_otp === b1.start_otp
      && va.labour_rating !== undefined);
    check('labour phone hidden before accept', va.labour_phone === null);
    await as('t_l3');
    let vl = (await q('select * from bookings_view where id = $1', [b1.id]))[0];
    check('labour sees customer name, not phone, not OTP',
      vl.user_name === 'Cust A' && vl.user_phone === null && vl.start_otp === null);
    await fails('labour cannot read bookings.start_otp directly', 'select start_otp from bookings', [], /permission denied/);
    check('labour cannot see customer profile row', (await q(`select * from profiles where id = 't_a'`)).length === 0);
    const l3jobs = (await q('select id from bookings_view')).map((r) => r.id);
    check('labour t_l3 sees only own jobs (b1)', l3jobs.length === 1 && l3jobs[0] === b1.id, l3jobs);
    await as('t_l8');
    const l8jobs = (await q('select id from bookings order by id')).map((r) => r.id);
    check('labour t_l8 sees only own jobs (b2, b3)', JSON.stringify(l8jobs) === JSON.stringify([b2.id, b3.id]), l8jobs);
    await as('t_b');
    check('customer B cannot see A booking (view)', (await q('select * from bookings_view where id = $1', [b1.id])).length === 0);
    check('customer B cannot see A booking (table)', (await q('select id from bookings where id = $1', [b1.id])).length === 0);
    check('customer B sees own only', (await q('select id from bookings_view')).every((r) => r.id !== b1.id && r.id !== b3.id));
    await fails('customer B cannot cancel A booking', 'select cancel_booking($1, $2)', [b1.id, 'x'], /not allowed/);

    // --- accept, phones, OTP start
    await as('t_l3');
    const acc = await rpc1('select * from labour_respond($1, true)', [b1.id]);
    check('labour accepts; RPC result hides OTP', acc.status === 'accepted' && acc.start_otp === null);
    vl = (await q('select user_phone, start_otp from bookings_view where id = $1', [b1.id]))[0];
    check('after accept labour sees customer phone, still no OTP', vl.user_phone === '9000000001' && vl.start_otp === null);
    await as('t_a');
    va = (await q('select labour_phone, start_otp from bookings_view where id = $1', [b1.id]))[0];
    check('after accept customer sees labour phone', va.labour_phone === '9111111103');
    await as('t_l3');
    const wrong = va.start_otp === '0000' ? '1111' : '0000';
    const wr = await rpc1('select * from start_job($1, $2)', [b1.id, wrong]);
    check('start_job with wrong OTP: stays accepted, otp_attempts 1', wr.status === 'accepted' && wr.otp_attempts === 1);
    const st = await rpc1('select * from start_job($1, $2)', [b1.id, va.start_otp]);
    check('start_job with right OTP -> started', st.status === 'started' && st.started_at !== null);

    // --- cancel rules
    await as('t_a');
    await fails('customer cannot cancel a started job', 'select cancel_booking($1, $2)', [b1.id, 'x'], /job is started/);
    await as('t_b');
    const cb2 = await rpc1('select * from cancel_booking($1, $2)', [b2.id, 'Galti se book']);
    check('customer cancels assigned job with reason', cb2.status === 'cancelled' && cb2.cancel_reason === 'Galti se book'
      && cb2.cancelled_by === 't_b');
    await fails('cannot cancel twice', 'select cancel_booking($1, null)', [b2.id], /job is cancelled/);

    // --- complete + rate
    await as('t_a');
    await fails('cannot rate before done', 'select rate_booking($1, 4, null)', [b1.id], /job is started/);
    await as('t_l3');
    const dn = await rpc1('select * from complete_booking($1)', [b1.id]);
    check('labour completes started job', dn.status === 'done' && dn.done_at !== null);
    await fails('cannot complete twice', 'select complete_booking($1)', [b1.id], /job is done/);
    await as('t_b');
    await fails('other customer cannot rate', 'select rate_booking($1, 5, null)', [b1.id], /not allowed/);
    await as('t_a');
    await q(`select rate_booking($1, 4, 'theek')`, [b1.id]);
    await fails('cannot rate twice', 'select rate_booking($1, 5, null)', [b1.id], /already rated/);
    await as('t_l3');
    const lp = (await q('select rating_avg, rating_count, jobs_done from labour_profiles'))[0];
    check('rating_avg/count/jobs_done updated', lp.rating_avg === '4.00' && lp.rating_count === 1 && lp.jobs_done === 1, lp);
    const sum = (await rpc1('select my_jobs_summary() s')).s;
    console.log('  my_jobs_summary:', JSON.stringify(sum));
    check('summary: 1 job, 400 earned this month, rating 4', sum.jobs_done === 1 && sum.earnings_month === 400
      && Number(sum.rating_avg) === 4);
    check('labour sees own rating row', (await q('select stars from ratings'))[0]?.stars === 4);

    // --- admin only
    await fails('non-admin cannot set rates', `select admin_set_rate('bhatti', 999)`, [], /admin only/);
    await fails('internal assign_booking not callable', 'select assign_booking($1)', [b1.id], /permission denied/);
    check('rates readable', (await q('select count(*)::int n from skill_rates'))[0].n === 10);

    // --- v2.1 address book. Viman Nagar and Kharadi (Pune); a labour 2 km south of Kharadi.
    await owner();
    await q(`insert into profiles (id, name, phone) values ('t_pune', 'Lab Pune', '9111111199')`);
    await q(`insert into labour_profiles (user_id, aadhaar_last4, aadhaar_hash, aadhaar_consent_at, skills,
                                          lat, lng, max_travel_km, is_online, status)
             values ('t_pune', '0099', 't_h99', now(), '{bhatti}', 18.5335, 73.9348, 10, true, 'approved')`);
    await q(`insert into labour_slots (user_id, weekday, start_time, end_time) values ('t_pune', 1, '09:00', '17:00')`);
    await as('t_a');
    const up = (id, label, kind, line, lm, lat, lng, def) => rpc1(
      'select * from upsert_address($1, $2, $3, $4, $5, $6, $7, $8)', [id, label, kind, line, lm, lat, lng, def]);
    const viman = await up(null, 'Ghar', 'home', 'Viman Nagar, Pune', null, 18.5679, 73.9143, false);
    check('first address auto-default', viman.is_default === true && viman.user_id === 't_a');
    const kharadi = await up(null, 'Bakery', 'work', 'Kharadi, Pune', 'Near EON IT Park', 18.5515, 73.9348, true);
    let mine = await q('select id, is_default from saved_addresses order by id');
    check('A has 2 addresses, only Kharadi default', mine.length === 2
      && mine.filter((r) => r.is_default).length === 1 && mine.find((r) => r.is_default).id === kharadi.id, mine);
    const viman2 = await up(viman.id, 'Ghar', 'home', 'Viman Nagar, Pune 411014', '', 18.5679, 73.9143, true);
    mine = await q('select id, is_default from saved_addresses where is_default');
    check('update own address + set default clears the other', viman2.address_line.endsWith('411014')
      && viman2.landmark === null && mine.length === 1 && mine[0].id === viman.id);
    await up(kharadi.id, 'Bakery', 'work', 'Kharadi, Pune', 'Near EON IT Park', 18.5515, 73.9348, true);
    await fails('bad kind rejected', 'select upsert_address(null, $1, $2, $3, null, 1, 1, false)', ['x', 'shop', 'y'], /bad kind/);
    await fails('direct insert blocked (writes via RPC only)',
      `insert into saved_addresses (user_id, label, address_line, lat, lng) values ('t_a', 'x', 'y', 1, 1)`, [], /permission denied/);

    await as('t_b');
    check('B cannot see A addresses', (await q('select * from saved_addresses')).length === 0);
    await fails('B cannot edit A address', 'select upsert_address($1, $2, $3, $4, null, 1, 1, false)',
      [kharadi.id, 'hack', 'other', 'x'], /not allowed/);
    await fails('B cannot delete A address', 'select delete_address($1)', [kharadi.id], /not allowed/);
    await fails('B cannot book with A address id',
      `select create_booking('bhatti', $1, '10:00', '12:00', 18.5679, 73.9143, 'x', null, 5, $2)`, [mon, kharadi.id],
      /address not allowed/);

    await as('t_a');
    const bk = await rpc1(`select * from create_booking('bhatti', $1, '10:00', '12:00', 18.5679, 73.9143,
                             'Viman Nagar GPS', null, 5, $2)`, [mon, kharadi.id]);
    console.log('  bk', show(bk), bk.lat, bk.lng, bk.address);
    check('booking with p_address_id snapshots Kharadi (ignores Viman lat/lng/address)',
      bk.address_id === kharadi.id && bk.lat === 18.5515 && bk.lng === 73.9348
      && bk.address === 'Kharadi, Pune, Near EON IT Park');
    check('distance measured from Kharadi (~2 km, not ~4.4 km from Viman Nagar)',
      bk.labour_id === 't_pune' && Math.abs(bk.distance_km - 2) < 0.1, bk.distance_km);
    check('bookings_view exposes address_id',
      (await q('select address_id from bookings_view where id = $1', [bk.id]))[0]?.address_id === kharadi.id);
    await q('select delete_address($1)', [kharadi.id]);
    const bkAfter = (await q('select address_id, lat, address from bookings_view where id = $1', [bk.id]))[0];
    check('delete_address -> booking.address_id null, snapshot kept',
      bkAfter.address_id === null && bkAfter.lat === 18.5515 && bkAfter.address.startsWith('Kharadi'));
    mine = await q('select id, is_default from saved_addresses');
    check('remaining address becomes default after deleting default', mine.length === 1 && mine[0].is_default);

    // --- set_max_travel
    await as('t_l3');
    await q('select set_max_travel(25)');
    check('labour set_max_travel(25)', (await q('select max_travel_km from labour_profiles'))[0].max_travel_km === 25);
    await fails('set_max_travel(0) fails', 'select set_max_travel(0)', [], /1-50/);
    await fails('set_max_travel(51) fails', 'select set_max_travel(51)', [], /1-50/);
    await as('t_a');
    await fails('customer cannot set_max_travel', 'select set_max_travel(10)', [], /register as labour/);

    // --- v2.2. Admin user; Mon 14-16 near Lucknow. t_l3 (3 km) and t_l8 (8 km) online.
    await owner();
    await q(`insert into profiles (id, name) values ('t_adm', 'Admin')`);
    await q(`insert into admin_grants (user_id, granted_by) values ('t_adm', 'test')`);
    // t_l8 works every day so backdated bookings can be reassigned to it
    await q(`insert into labour_slots (user_id, weekday, start_time, end_time)
             select 't_l8', d, '00:00', '23:59' from generate_series(0, 6) d where d <> 1`);
    const ids = (rows) => rows.map((r) => r.user_id).sort().join(',');

    // push tokens
    for (const u of ['t_a', 't_b', 't_l3', 't_l8']) { await as(u); await q('select save_push_token($1)', ['tok_' + u]); }
    await as('t_a'); await q('select save_push_token($1)', ['tok_t_a']);  // upsert, no dup
    check('customer push_targets -> labour token only',
      JSON.stringify(await q('select * from push_targets($1)', [b1.id])) === JSON.stringify([{ user_id: 't_l3', token: 'tok_t_l3' }]));
    await as('t_l3');
    check('labour push_targets -> customer token only',
      JSON.stringify(await q('select * from push_targets($1)', [b1.id])) === JSON.stringify([{ user_id: 't_a', token: 'tok_t_a' }]));
    await as('t_b');
    check('outsider push_targets -> nothing', (await q('select * from push_targets($1)', [b1.id])).length === 0);
    check('push_tokens table: only own row', ids(await q('select user_id from push_tokens')) === 't_b');
    await as('t_adm');
    check('admin push_targets -> both', ids(await q('select * from push_targets($1)', [b1.id])) === 't_a,t_l3');

    // preferred labour
    await as('t_a');
    const pbook = (pref) => rpc1(`select * from create_booking('bhatti', $1, '14:00', '16:00', 26.85, 80.95, 'addr', null, 10, null, $2)`, [mon, pref]);
    const p1 = await pbook('t_l8');
    check('preferred labour (8 km) picked over nearer 3 km', p1.labour_id === 't_l8', show(p1));
    await q('select cancel_booking($1, null)', [p1.id]);
    const c1 = await pbook('t_pune');
    check('ineligible preferred (Pune) ignored -> nearest t_l3', c1.labour_id === 't_l3', show(c1));

    // labour_cancel
    await as('t_l3');
    await fails('labour_cancel before accept fails', 'select labour_cancel($1, $2)', [c1.id, 'x'], /job is assigned/);
    await q('select labour_respond($1, true)', [c1.id]);
    await as('t_l8');
    await fails('other labour cannot labour_cancel', 'select labour_cancel($1, $2)', [c1.id, 'x'], /not your job/);
    await as('t_l3');
    const lc = await rpc1('select * from labour_cancel($1, $2)', [c1.id, 'Bimar hoon']);
    check('labour_cancel reassigns to t_l8, hides OTP', lc.status === 'assigned' && lc.labour_id === 't_l8'
      && lc.rejected_by.includes('t_l3') && lc.start_otp === null && lc.labour_cancel_reason === 'Bimar hoon', show(lc));
    let lp3 = (await q('select cancel_count, flagged from labour_profiles'))[0];
    check('cancel_count 1, not flagged', lp3.cancel_count === 1 && lp3.flagged === false, lp3);
    await owner(); await q(`update labour_profiles set cancel_count = 2 where user_id = 't_l8'`);
    await as('t_l8');
    await q('select labour_respond($1, true)', [c1.id]);
    const lc2 = await rpc1('select * from labour_cancel($1, null)', [c1.id]);
    check('second labour_cancel -> no one left -> no_match', lc2.status === 'no_match', show(lc2));
    let lp8 = (await q('select cancel_count, flagged from labour_profiles'))[0];
    check('3rd cancel flags labour', lp8.cancel_count === 3 && lp8.flagged === true, lp8);

    // flagged skipped
    await as('t_a');
    const c2 = await rpc1(`select * from create_booking('bhatti', $1, '14:00', '16:00', 26.85, 80.95, 'addr', null, 10, null, 't_l8')`, [mon]);
    check('flagged preferred labour skipped -> t_l3', c2.labour_id === 't_l3', show(c2));

    // admin_set_flag
    await fails('non-admin cannot admin_set_flag', `select admin_set_flag('t_l8', false)`, [], /admin only/);
    await as('t_adm');
    await q(`select admin_set_flag('t_l8', false)`);
    lp8 = (await q(`select cancel_count, flagged from labour_profiles where user_id = 't_l8'`))[0];
    check('admin clears flag (counters reset)', lp8.flagged === false && lp8.cancel_count === 0, lp8);
    check('admin sees flagged list', (await q('select user_id from labour_profiles where flagged')).length === 0);

    // report_no_show on c2 (t_l3)
    await as('t_l3'); await q('select labour_respond($1, true)', [c2.id]);
    await as('t_a');
    await fails('report_no_show before start+15 fails', 'select report_no_show($1)', [c2.id], /too early/);
    await owner();
    await q(`update bookings set work_date = current_date - 1 where id = $1`, [c2.id]);
    await q(`update labour_profiles set no_show_count = 1 where user_id = 't_l3'`);
    await as('t_b');
    await fails('other customer cannot report_no_show', 'select report_no_show($1)', [c2.id], /not allowed/);
    await as('t_a');
    const ns = await rpc1('select * from report_no_show($1)', [c2.id]);
    check('report_no_show reassigns to t_l8', ns.status === 'assigned' && ns.labour_id === 't_l8'
      && ns.rejected_by.includes('t_l3'), show(ns));
    await owner();
    lp3 = (await q(`select no_show_count, flagged from labour_profiles where user_id = 't_l3'`))[0];
    check('2nd no-show flags labour', lp3.no_show_count === 2 && lp3.flagged === true, lp3);

    // OTP attempts
    await as('t_l8'); await q('select labour_respond($1, true)', [c2.id]);
    await as('t_a');
    const otp1 = (await q('select start_otp from bookings_view where id = $1', [c2.id]))[0].start_otp;
    const bad = otp1 === '0000' ? '1111' : '0000';
    await as('t_l8');
    let att;
    for (let i = 0; i < 5; i++) att = await rpc1('select * from start_job($1, $2)', [c2.id, bad]);
    check('5 wrong OTPs -> otp_attempts 5, still accepted', att.otp_attempts === 5 && att.status === 'accepted');
    await fails('6th try (even right OTP) -> too many attempts', 'select start_job($1, $2)', [c2.id, otp1], /too many attempts/);
    await fails('labour cannot regen_otp', 'select regen_otp($1)', [c2.id], /not allowed/);
    await as('t_a');
    const otp2 = (await rpc1('select regen_otp($1) o', [c2.id])).o;
    const va2 = (await q('select start_otp, otp_attempts from bookings_view where id = $1', [c2.id]))[0];
    check('regen_otp: new 4-digit OTP in view, attempts 0', /^\d{4}$/.test(otp2) && va2.start_otp === otp2 && va2.otp_attempts === 0);
    await as('t_l8');
    check('start with regenerated OTP', (await rpc1('select * from start_job($1, $2)', [c2.id, otp2])).status === 'started');

    // rate_owner
    await fails('rate_owner before done fails', 'select rate_owner($1, 4, null)', [c2.id], /job is started/);
    await q('select complete_booking($1)', [c2.id]);
    await as('t_a');
    await fails('customer cannot rate_owner', 'select rate_owner($1, 4, null)', [c2.id], /not allowed/);
    await as('t_l8');
    await q(`select rate_owner($1, 4, 'achhe log')`, [c2.id]);
    await fails('rate_owner twice fails', 'select rate_owner($1, 5, null)', [c2.id], /already rated/);
    await as('t_l3');
    await q('select rate_owner($1, 2, null)', [b1.id]);
    await owner();
    const pa = (await q(`select owner_rating_avg, owner_rating_count from profiles where id = 't_a'`))[0];
    check('owner rating aggregates (4, 2 -> 3.00, 2)', pa.owner_rating_avg === '3.00' && pa.owner_rating_count === 2, pa);
    await as('t_l8');
    check('labour sees user_rating in bookings_view',
      (await q('select user_rating from bookings_view where id = $1', [c2.id]))[0]?.user_rating === '3.00');
    check('labour sees own owner_ratings row', (await q('select stars from owner_ratings'))[0]?.stars === 4);

    // report_issue
    await as('t_a');
    const rep = await rpc1('select * from report_issue($1, $2)', [c2.id, 'Late aaya']);
    check('customer reports labour', rep.reporter_id === 't_a' && rep.against_id === 't_l8');
    await as('t_b');
    await fails('outsider cannot report', 'select report_issue($1, $2)', [c2.id, 'x'], /not allowed/);
    check('outsider sees no reports', (await q('select * from reports')).length === 0);
    await as('t_l8');
    check('reported labour sees no reports', (await q('select * from reports')).length === 0);
    await as('t_adm');
    check('admin sees the report', (await q('select id from reports')).some((r) => r.id === rep.id));

    // app_settings
    await as('t_a');
    check('app_settings readable (seeded)', ids((await q('select key as user_id from app_settings'))) === 'support_phone,support_whatsapp');
    await fails('non-admin cannot admin_set_setting', `select admin_set_setting('support_phone', '1')`, [], /admin only/);
    await fails('direct update of app_settings blocked', `update app_settings set value = '1'`, [], /permission denied/);
    await as('t_adm');
    await q(`select admin_set_setting('support_phone', '9999900000')`);
    await as('t_b');
    check('setting updated by admin visible to users',
      (await q(`select value from app_settings where key = 'support_phone'`))[0].value === '9999900000');

    // --- v3 workspaces: capabilities come from server state, never from a client setter
    const wsOf = async (u) => { await as(u); return (await rpc1('select my_workspaces() w')).w; };
    const keyed = (w) => Object.fromEntries(w.workspaces.map((x) => [x.key, x]));
    let w = keyed(await wsOf('t_a'));
    check('customer: customer + worker(not_registered), no admin',
      w.customer?.status === 'available' && w.worker?.status === 'not_registered'
      && w.worker.can_receive_jobs === false && !w.admin, w);
    w = keyed(await wsOf('t_pune'));
    check('approved worker can receive jobs and still has customer', w.worker.status === 'approved'
      && w.worker.can_receive_jobs === true && w.customer && !w.admin, w);
    w = keyed(await wsOf('t_adm'));
    check('granted admin sees admin workspace', w.admin?.status === 'granted' && w.customer, w);
    await as('t_a');
    await fails('set_my_role removed', `select set_my_role('admin')`, [], /does not exist/);
    await fails('client cannot self-grant admin',
      `insert into admin_grants (user_id, granted_by) values ('t_a', 'me')`, [], /permission denied/);
    await fails('client cannot update admin_grants', `update admin_grants set user_id = 't_a'`, [], /permission denied/);
    check('customer sees no admin_grants rows', (await q('select * from admin_grants')).length === 0);
    await fails('profiles has no role column to write', `update profiles set role = 'admin'`, [], /column "role"/);
    check('non-admin is_admin() false', (await rpc1('select is_admin() a')).a === false);
    await as('t_adm');
    check('admin reads admin_grants', (await q('select user_id from admin_grants')).length === 1);

    // worker registration stays pending until approved; pending worker is never assigned
    await as('t_b');
    await q(`select register_labour('Cust B', '9000000002', '123412341234', true, '{bhatti}', 1, 26.85, 80.95, 'x', 10)`);
    w = keyed(await wsOf('t_b'));
    check('registration -> worker pending, cannot receive jobs, customer kept',
      w.worker.status === 'pending' && w.worker.can_receive_jobs === false && w.customer, w);
    await fails('pending worker cannot self-approve', `select admin_set_labour_status('t_b', 'approved')`, [], /admin only/);
    await as('t_l3');
    await fails('approved worker cannot approve others', `select admin_set_labour_status('t_b', 'approved')`, [], /admin only/);
    await as('t_adm');
    await q(`select admin_set_labour_status('t_b', 'rejected')`);
    w = keyed(await wsOf('t_b'));
    check('rejected worker status visible', w.worker.status === 'rejected' && w.worker.can_receive_jobs === false, w);
    await as('t_adm');
    await q(`select admin_set_flag('t_pune', true)`);
    w = keyed(await wsOf('t_pune'));
    check('flagged worker cannot receive jobs', w.worker.flagged === true && w.worker.can_receive_jobs === false, w);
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
