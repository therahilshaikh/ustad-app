# Ustad App – shared contract v2 (all agents read this first)

Single Android app (Expo, TypeScript, expo-router, react-native-paper). No website, no custom server.
Backend: Neon Postgres + Neon Auth (Google) + Neon Data API (PostgREST, RLS enforced, `auth.user_id()` = JWT sub).
Graphics: MaterialCommunityIcons + `src/components/Illustration.tsx`. NO emoji anywhere.
Language: Hindi + English via `t(key)` in `src/lib/i18n.ts` (every new label needs hi + en).
Copy: plain and short (avoid-ai-writing rules: no filler, no hype words, max ~5 words per label).

## DB rules (v2)
- `db/reset.sql` drops everything the app created (tables, view, functions, types). `db/schema.sql` creates it all fresh.
- NO `ALTER TABLE`, no "add column if not exists" patches, no drop/re-add of constraints. Plain CREATE statements, final shape only.
- `create extension if not exists` and `create or replace function` are fine.

## Skills (code, dept) - unchanged
khari: khari_mistri, gulli, table, bhatti, patre | cake: cake_mistri, cake_helper | general: helper, bathroom, sweeping

## Tables
- profiles(id text pk, name, phone, photo_url, role null|'user'|'labour'|'admin', lang, default_radius_km int default 5 check 1..50, created_at)
- labour_profiles(user_id pk fk, aadhaar_last4, aadhaar_hash unique, aadhaar_consent_at timestamptz not null, skills text[], experience_years, lat, lng, address,
    max_travel_km int default 5 check 1..50, is_online bool default true, status 'pending'|'approved'|'rejected', approved_by, approved_at,
    rating_avg numeric(3,2) default 0, rating_count int default 0, jobs_done int default 0)
- labour_slots(id, user_id, weekday 0-6 (0=Sun), start_time, end_time; end<=start means overnight)
- skill_rates(skill text pk, hourly_rate int not null)  -- INR per hour, admin edits, seed defaults (khari_mistri 250, gulli 150, table 150, bhatti 200, patre 120, cake_mistri 250, cake_helper 150, helper 120, bathroom 150, sweeping 120)
- bookings(id bigint, user_id, skill, work_date, start_time, end_time, lat, lng, address, note,
    radius_km int not null default 5 check 1..50,
    status 'searching'|'assigned'|'accepted'|'started'|'done'|'cancelled'|'no_match',
    labour_id, distance_km, rejected_by text[] default '{}',
    hourly_rate int, est_amount int,           -- snapshot at booking time
    start_otp text,                            -- 4 digits, visible only to the customer (and admin)
    assigned_at, accepted_at, started_at, done_at, cancelled_at, cancel_reason, cancelled_by,
    created_at)
- ratings(booking_id pk fk, user_id, labour_id, stars int 1-5, comment, created_at)
- view bookings_view (security_invoker): bookings + labour_name, labour_phone, labour_rating, user_name, user_phone.
  Phones are only shown once status in ('accepted','started','done'). start_otp only to the booking owner/admin.

## Assignment rule
Candidate labour: approved, is_online, has skill, lat/lng set, not the customer, not in rejected_by,
slot covers the window (incl. overnight from previous day), no overlapping assigned/accepted/started booking,
AND distance <= booking.radius_km AND distance <= labour.max_travel_km.
Order: distance, then rating_avg desc. None -> 'no_match'.
Accept timeout: an 'assigned' booking not accepted within 10 min is auto-moved to the next labour (that labour is added to rejected_by).
No pg_cron: do this lazily with `expire_stale_assignments()` called at the start of create_booking, get-type RPCs, and labour_respond.

## RPCs (POST /rpc/<name>)
ensure_profile(p_name, p_photo) -> profiles
set_my_role(p_role)
set_my_radius(p_km int) -> void                         -- customer default radius
register_labour(p_name, p_phone, p_aadhaar, p_consent bool, p_skills, p_experience, p_lat, p_lng, p_address, p_max_travel_km)
set_my_slots(p_slots jsonb), set_online(p_online bool)
create_booking(p_skill, p_work_date, p_start, p_end, p_lat, p_lng, p_address, p_note, p_radius_km) -> bookings
retry_booking(p_booking_id, p_radius_km) -> bookings    -- no_match: try again, optionally wider radius
labour_respond(p_booking_id, p_accept) -> bookings
start_job(p_booking_id, p_otp text) -> bookings         -- labour enters customer's OTP
complete_booking(p_booking_id) -> bookings              -- labour or customer, only from 'started'
cancel_booking(p_booking_id, p_reason text) -> bookings -- customer before 'started', or admin
rate_booking(p_booking_id, p_stars, p_comment) -> void  -- customer, once, only 'done'; updates labour rating_avg/count
my_jobs_summary() -> json {jobs_done, earnings_month, rating_avg}   -- labour
admin_set_labour_status(p_user_id, p_status), admin_set_rate(p_skill, p_rate)
expire_stale_assignments() -> int

## api.ts additions (app agent)
setMyRadius, setOnline, retryBooking, startJob, cancelBooking(id, reason), rateBooking, getRates, getJobsSummary, adminSetRate.
createBooking takes radius_km. registerLabour takes consent + max_travel_km.

## UX additions (app agent)
Customer booking flow: add "Kitni door tak?" step with chips 2 / 5 / 10 / 15 / 20 km + "Apna" (custom number 1-50). Default = profile.default_radius_km (5). Choice is saved as new default.
Show estimated price (hourly_rate x hours) before confirm. Payment: "Cash on completion".
no_match screen: "Door tak dhundhein" button -> retry with next bigger radius.
Assigned/accepted: worker name, rating stars, distance, call button (tel:) once accepted, big 4-digit start OTP.
Done: 5-star rating sheet. Cancel with reason chips (Plan badal gaya / Worker nahi aaya / Galti se book / Other).
Labour: online/offline switch on home, max travel radius on register + editable, enter OTP to start, "Kaam khatam" button, earnings + rating summary card, Aadhaar consent checkbox (required) on register.
Admin: rates tab (edit hourly rate per skill), ratings shown on labour cards.

## v2.1 additions (lead, after v2 started)
### Address book (quick-commerce style)
Customer books for ANY address, not only current GPS (e.g. user in Viman Nagar books for his Kharadi bakery).
- table saved_addresses(id bigint identity pk, user_id text fk profiles on delete cascade, label text not null, kind 'home'|'work'|'other',
  address_line text not null, landmark text, lat float8 not null, lng float8 not null, is_default bool default false, created_at). Owner-only RLS. One default per user.
- bookings.address_id bigint null references saved_addresses on delete set null (lat/lng/address stay as snapshot).
- RPCs: upsert_address(p_id bigint, p_label, p_kind, p_address_line, p_landmark, p_lat, p_lng, p_is_default) -> saved_addresses; delete_address(p_id) -> void.
  create_booking gets extra last param p_address_id bigint default null.
- set_max_travel(p_km int) -> void (labour edits travel radius after registration).
- api.ts: getAddresses, upsertAddress, deleteAddress, setMaxTravel.

### Uber-style UI (reuse libraries, minimal custom code)
- react-native-maps (Google provider) as the customer home background; @gorhom/bottom-sheet (+ reanimated, gesture-handler) for the booking steps over the map.
- Address search: Photon geocoder, free, no key: GET https://photon.komoot.io/api/?q=<text>&lat=<lat>&lon=<lng>&limit=6 ; reverse: GET https://photon.komoot.io/reverse?lat=..&lon=..
- New-address screen: full map with fixed center pin, search box on top, "Meri location" button, reverse-geocoded line under the pin, label chips (Ghar / Bakery / Other + custom name), save.
- Google Maps key from env EXPO_PUBLIC_GOOGLE_MAPS_KEY -> android.config.googleMaps.apiKey (convert app.json to app.config.ts keeping every existing setting/plugin).
- Look: Uber-like: white surfaces, black primary buttons, one accent colour, large type, rounded sheets, no gradients, no glow, safe-area aware, empty states with one clear action.

## v2.2 gap fixes (from docs/pronto-case-study.md)
DB (fresh CREATE only, no ALTER):
- push_tokens(user_id text pk fk profiles on delete cascade, token text not null, updated_at). RPC save_push_token(p_token). RPC push_targets(p_booking_id) -> table(user_id, token): returns the OTHER party's token(s) for a booking the caller is part of (customer <-> assigned labour); admin gets both. Client sends via Expo push API.
- labour_profiles counters: no_show_count int default 0, cancel_count int default 0, flagged bool default false (auto true when no_show_count >= 2 or cancel_count >= 3; admin can clear via admin_set_flag(p_user_id, p_flagged)). Flagged labour is not assigned.
- labour_cancel(p_booking_id, p_reason) -> bookings: assigned labour cancels after accepting (before 'started'): cancel_count+1, labour added to rejected_by, booking reassigned (assign_booking) -> new labour or no_match.
- report_no_show(p_booking_id) -> bookings: customer, booking 'accepted' and now >= start time + 15 min: labour no_show_count+1, added to rejected_by, reassign.
- OTP attempts: bookings.otp_attempts int default 0; start_job fails with 'too many attempts' after 5 wrong tries (customer can read a fresh OTP via regen_otp(p_booking_id), owner only, resets attempts).
- Rebook same worker: create_booking gets p_preferred_labour text default null: if that labour passes every assignment rule, assign them first, else normal nearest.
- Instant booking: no DB change (app sends today's date + now rounded up to next 15 min + chosen hours).
- Two-way rating: owner_ratings(booking_id pk, labour_id, user_id, stars 1-5, comment, created_at); RPC rate_owner(p_booking_id, p_stars, p_comment) labour once, only 'done'. profiles.owner_rating_avg numeric(3,2) default 0, owner_rating_count int default 0, shown to labour in bookings_view as user_rating.
- reports(id, booking_id, reporter_id, against_id, reason text, created_at); RPC report_issue(p_booking_id, p_reason); admin reads all.
- app_settings(key text pk, value text): seed support_phone '' and support_whatsapp ''; readable by authenticated, admin_set_setting(p_key, p_value).
App (after uber-ui):
- Register for Expo push (expo-notifications), save_push_token; after create/accept/cancel/no-show/start/done RPC, fetch push_targets and POST https://exp.host/--/api/v2/push/send with a short hi/en message. Tapping opens the booking.
- Customer: "Worker nahi aaya" (after start+15 min), "Isi worker ko phir bulao" on done bookings, "Abhi chahiye" quick option (now + 2/4/8 h), report button, support call/WhatsApp from app_settings.
- Labour: cancel after accept (reason chips), rate the owner after done, report button, see owner rating on job card.
- Admin: flagged labour list with no-show/cancel counts and clear-flag, reports tab, support number setting.
- Privacy policy + terms: web-callback/privacy/index.html and web-callback/terms/index.html (plain Hinglish + English), linked from login and settings.
