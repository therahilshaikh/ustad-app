-- Ustad App schema v3 for Neon Postgres (Neon Auth + Data API).
-- Fresh create only: run reset.sql first if objects already exist.
-- v3: no scalar profiles.role. Workspaces derive from server state (see docs/workspace-contract.md):
--   customer = any signed-in profile; worker = own labour_profiles row (assignment needs 'approved');
--   admin = row in admin_grants, inserted only by the database owner. The app keeps the active choice.

create extension if not exists pgcrypto;
create extension if not exists pg_session_jwt;  -- provides auth.user_id()

-- ---------------------------------------------------------------- tables

create table profiles (
  id                text primary key,                 -- auth.user_id()
  name              text,
  phone             text,
  photo_url         text,
  lang              text not null default 'hi' check (lang in ('hi','en')),
  default_radius_km int  not null default 5 check (default_radius_km between 1 and 50),
  owner_rating_avg  numeric(3,2) not null default 0,   -- labour -> customer ratings
  owner_rating_count int not null default 0,
  created_at        timestamptz not null default now()
);

-- Admin capability. No RPC or client grant writes here: the database owner inserts rows by hand.
create table admin_grants (
  user_id    text primary key references profiles(id) on delete cascade,
  granted_by text not null,                 -- free text: who granted it, outside the app
  note       text,
  granted_at timestamptz not null default now()
);

create table skill_rates (
  skill       text primary key,
  hourly_rate int  not null check (hourly_rate >= 0)  -- INR per hour
);

create table labour_profiles (
  user_id            text primary key references profiles(id) on delete cascade,
  aadhaar_last4      text not null,
  aadhaar_hash       text not null unique,            -- sha256 of 12 digits
  aadhaar_consent_at timestamptz not null,
  skills             text[] not null default '{}',
  experience_years   int  not null default 0 check (experience_years >= 0),
  lat                float8,
  lng                float8,
  address            text,
  max_travel_km      int  not null default 5 check (max_travel_km between 1 and 50),
  is_online          boolean not null default true,
  status             text not null default 'pending' check (status in ('pending','approved','rejected')),
  approved_by        text references profiles(id),
  approved_at        timestamptz,
  rating_avg         numeric(3,2) not null default 0,
  rating_count       int not null default 0,
  jobs_done          int not null default 0,
  no_show_count      int not null default 0,
  cancel_count       int not null default 0,              -- cancels after accepting
  flagged            boolean not null default false,      -- never assigned while true
  created_at         timestamptz not null default now()
);

create table labour_slots (
  id         bigint generated always as identity primary key,
  user_id    text not null references profiles(id) on delete cascade,
  weekday    int  not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_time time not null,
  end_time   time not null,              -- end < start = overnight (e.g. 22:00-06:00)
  check (end_time <> start_time)
);

-- Customer address book. Bookings keep their own lat/lng/address snapshot.
create table saved_addresses (
  id           bigint generated always as identity primary key,
  user_id      text not null references profiles(id) on delete cascade,
  label        text not null,
  kind         text not null default 'other' check (kind in ('home','work','other')),
  address_line text not null,
  landmark     text,
  lat          float8 not null,
  lng          float8 not null,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now()
);

create table bookings (
  id           bigint generated always as identity primary key,
  user_id      text not null references profiles(id) on delete cascade,
  skill        text not null references skill_rates(skill),
  work_date    date not null,
  start_time   time not null,
  end_time     time not null,             -- end < start = overnight
  lat          float8 not null,
  lng          float8 not null,
  address      text,
  address_id   bigint references saved_addresses(id) on delete set null,  -- source address, if any
  note         text,
  radius_km    int  not null default 5 check (radius_km between 1 and 50),
  status       text not null default 'searching'
               check (status in ('searching','assigned','accepted','started','done','cancelled','no_match')),
  labour_id    text references profiles(id),
  distance_km  float8,
  rejected_by  text[] not null default '{}',   -- labour who said no or timed out
  hourly_rate  int,                            -- snapshot at booking time
  est_amount   int,
  start_otp    text,                           -- 4 digits; owner/admin only (via bookings_view)
  otp_attempts int  not null default 0,        -- wrong start_job tries since last OTP
  labour_cancel_reason text,                   -- last labour_cancel reason (booking was reassigned)
  assigned_at  timestamptz,
  accepted_at  timestamptz,
  started_at   timestamptz,
  done_at      timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  cancelled_by text references profiles(id),
  created_at   timestamptz not null default now(),
  check (end_time <> start_time)
);

create table ratings (
  booking_id bigint primary key references bookings(id) on delete cascade,
  user_id    text not null references profiles(id) on delete cascade,
  labour_id  text not null references profiles(id) on delete cascade,
  stars      int  not null check (stars between 1 and 5),
  comment    text,
  created_at timestamptz not null default now()
);

-- Labour rates the customer (owner) once per done booking.
create table owner_ratings (
  booking_id bigint primary key references bookings(id) on delete cascade,
  labour_id  text not null references profiles(id) on delete cascade,
  user_id    text not null references profiles(id) on delete cascade,
  stars      int  not null check (stars between 1 and 5),
  comment    text,
  created_at timestamptz not null default now()
);

create table push_tokens (
  user_id    text primary key references profiles(id) on delete cascade,
  token      text not null,
  updated_at timestamptz not null default now()
);

create table reports (
  id          bigint generated always as identity primary key,
  booking_id  bigint not null references bookings(id) on delete cascade,
  reporter_id text not null references profiles(id) on delete cascade,
  against_id  text references profiles(id) on delete set null,
  reason      text not null,
  created_at  timestamptz not null default now()
);

create table app_settings (
  key   text primary key,
  value text not null default ''
);

-- ---------------------------------------------------------------- indexes

create index labour_profiles_status_idx on labour_profiles (status);
create index labour_profiles_skills_idx on labour_profiles using gin (skills);
create index labour_slots_user_day_idx  on labour_slots (user_id, weekday);
create index bookings_user_idx          on bookings (user_id, created_at desc);
create index bookings_labour_date_idx   on bookings (labour_id, work_date);
create index bookings_status_idx        on bookings (status);
create index ratings_labour_idx         on ratings (labour_id);
create index saved_addresses_user_idx   on saved_addresses (user_id, created_at);
create unique index saved_addresses_one_default on saved_addresses (user_id) where is_default;
create index bookings_address_idx       on bookings (address_id);
create index owner_ratings_user_idx     on owner_ratings (user_id);
create index reports_booking_idx        on reports (booking_id);

-- ---------------------------------------------------------------- seed

insert into skill_rates (skill, hourly_rate) values
  ('khari_mistri', 250), ('gulli', 150), ('table', 150), ('bhatti', 200), ('patre', 120),
  ('cake_mistri', 250), ('cake_helper', 150),
  ('helper', 120), ('bathroom', 150), ('sweeping', 120);

insert into app_settings (key, value) values ('support_phone', ''), ('support_whatsapp', '');

-- ---------------------------------------------------------------- helpers

-- Single source of the caller id (JWT sub). Runs as owner, so policies work even if
-- authenticated lacks usage on schema auth. Every function below uses this.
create or replace function current_uid() returns text
language sql stable security definer set search_path = public as $$
  select auth.user_id();
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admin_grants where user_id = current_uid());
$$;

create or replace function haversine_km(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 language sql immutable as $$
  select 2 * 6371 * asin(sqrt(
           power(sin(radians(lat2 - lat1) / 2), 2) +
           cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
         ));
$$;

-- Absolute time range of a shift starting on day d; end <= start rolls over to d+1.
create or replace function shift_range(d date, s time, e time) returns tsrange
language sql immutable as $$
  select tsrange(d + s, d + e + case when e <= s then interval '1 day' else interval '0' end, '[)');
$$;

create or replace function new_otp() returns text
language sql volatile as $$
  select lpad((floor(random() * 10000))::int::text, 4, '0');
$$;

-- Pick nearest free labour within both radii and update the booking; p_preferred wins if it
-- passes every rule. Flagged labour is skipped.
-- Sets 'assigned' (with fresh OTP) or 'no_match'. Internal; not granted to clients.
create or replace function assign_booking(p_booking_id bigint, p_preferred text default null) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  b    bookings;
  pick record;
begin
  select * into b from bookings where id = p_booking_id for update;

  select lp.user_id, haversine_km(b.lat, b.lng, lp.lat, lp.lng) as km
    into pick
    from labour_profiles lp
   where lp.status = 'approved'
     and lp.is_online
     and not lp.flagged
     and b.skill = any (lp.skills)
     and lp.lat is not null and lp.lng is not null
     and lp.user_id <> b.user_id
     and not (lp.user_id = any (b.rejected_by))
     and haversine_km(b.lat, b.lng, lp.lat, lp.lng) <= b.radius_km
     and haversine_km(b.lat, b.lng, lp.lat, lp.lng) <= lp.max_travel_km
     -- a slot on the work day, or an overnight slot from the previous day, covers the window
     and exists (select 1 from labour_slots s
                   cross join (values (b.work_date), (b.work_date - 1)) sd(d)
                  where s.user_id = lp.user_id
                    and s.weekday = extract(dow from sd.d)::int
                    and shift_range(sd.d, s.start_time, s.end_time)
                        @> shift_range(b.work_date, b.start_time, b.end_time))
     and not exists (select 1 from bookings o
                      where o.labour_id = lp.user_id
                        and o.id <> b.id
                        and o.status in ('assigned','accepted','started')
                        and o.work_date between b.work_date - 1 and b.work_date + 1
                        and shift_range(o.work_date, o.start_time, o.end_time)
                            && shift_range(b.work_date, b.start_time, b.end_time))
   order by (lp.user_id = p_preferred) is true desc, km, lp.rating_avg desc
   limit 1;

  if not found then
    update bookings set status = 'no_match', labour_id = null, distance_km = null,
                        start_otp = null, assigned_at = null
     where id = b.id returning * into b;
  else
    update bookings set status = 'assigned', labour_id = pick.user_id,
                        distance_km = round(pick.km::numeric, 2)::float8,
                        start_otp = new_otp(), otp_attempts = 0, assigned_at = now()
     where id = b.id returning * into b;
  end if;
  return b;
end;
$$;

-- ---------------------------------------------------------------- RPCs

-- Move 'assigned' bookings not accepted within 10 min to the next labour.
create or replace function expire_stale_assignments() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select id from bookings
            where status = 'assigned' and assigned_at < now() - interval '10 minutes'
            for update skip locked
  loop
    update bookings set rejected_by = array_append(rejected_by, labour_id),
                        labour_id = null, distance_km = null, status = 'searching'
     where id = r.id;
    perform assign_booking(r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Create own profile on first login; fills name/photo if empty. Returns the row.
create or replace function ensure_profile(p_name text default null, p_photo text default null)
returns profiles
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  p   profiles;
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into profiles (id, name, photo_url) values (uid, p_name, p_photo)
  on conflict (id) do update
     set name      = coalesce(profiles.name, excluded.name),
         photo_url = coalesce(excluded.photo_url, profiles.photo_url)
  returning * into p;
  return p;
end;
$$;

-- Workspaces the caller may open. Read-only; the active choice lives in the app.
-- {"user_id": "...", "workspaces": [
--   {"key":"customer","status":"available"},
--   {"key":"worker","status":"not_registered|pending|approved|rejected","flagged":bool,"can_receive_jobs":bool},
--   {"key":"admin","status":"granted"}  -- only when an admin_grants row exists
-- ]}
create or replace function my_workspaces() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  uid text := current_uid();
  lp  labour_profiles;
  ws  jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid) then
    raise exception 'no profile; call ensure_profile first';
  end if;
  select * into lp from labour_profiles where user_id = uid;
  ws := jsonb_build_array(jsonb_build_object('key', 'customer', 'status', 'available'));
  ws := ws || jsonb_build_array(jsonb_build_object(
          'key', 'worker',
          'status', coalesce(lp.status, 'not_registered'),
          'flagged', coalesce(lp.flagged, false),
          'can_receive_jobs', coalesce(lp.status = 'approved' and not lp.flagged, false)));
  if is_admin() then
    ws := ws || jsonb_build_array(jsonb_build_object('key', 'admin', 'status', 'granted'));
  end if;
  return json_build_object('user_id', uid, 'workspaces', ws);
end;
$$;

create or replace function set_my_radius(p_km int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if current_uid() is null then raise exception 'not signed in'; end if;
  if p_km is null or p_km not between 1 and 50 then raise exception 'radius must be 1-50 km'; end if;
  update profiles set default_radius_km = p_km where id = current_uid();
  if not found then raise exception 'no profile; call ensure_profile first'; end if;
end;
$$;

create or replace function register_labour(
  p_name text, p_phone text, p_aadhaar text, p_consent boolean, p_skills text[], p_experience int,
  p_lat float8, p_lng float8, p_address text, p_max_travel_km int default 5
) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid    text := current_uid();
  digits text := regexp_replace(coalesce(p_aadhaar, ''), '\D', '', 'g');
  h      text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_consent is not true then raise exception 'aadhaar consent required'; end if;
  if length(digits) <> 12 then raise exception 'aadhaar must be 12 digits'; end if;
  if p_skills is null or cardinality(p_skills) = 0 then raise exception 'pick at least one skill'; end if;
  if exists (select 1 from unnest(p_skills) s where s not in (select skill from skill_rates)) then
    raise exception 'unknown skill';
  end if;
  if coalesce(p_max_travel_km, 5) not between 1 and 50 then raise exception 'travel must be 1-50 km'; end if;
  h := encode(digest(digits, 'sha256'), 'hex');
  if exists (select 1 from labour_profiles where aadhaar_hash = h and user_id <> uid) then
    raise exception 'aadhaar already registered';
  end if;

  insert into profiles (id, name, phone) values (uid, p_name, p_phone)
  on conflict (id) do update
     set name  = excluded.name,
         phone = excluded.phone;

  insert into labour_profiles (user_id, aadhaar_last4, aadhaar_hash, aadhaar_consent_at, skills,
                               experience_years, lat, lng, address, max_travel_km)
  values (uid, right(digits, 4), h, now(), p_skills, coalesce(p_experience, 0),
          p_lat, p_lng, p_address, coalesce(p_max_travel_km, 5))
  on conflict (user_id) do update
     set aadhaar_last4 = excluded.aadhaar_last4, aadhaar_hash = excluded.aadhaar_hash,
         aadhaar_consent_at = excluded.aadhaar_consent_at,
         skills = excluded.skills, experience_years = excluded.experience_years,
         lat = excluded.lat, lng = excluded.lng, address = excluded.address,
         max_travel_km = excluded.max_travel_km,
         status = 'pending', approved_by = null, approved_at = null;
end;
$$;

-- Replaces all own slots. p_slots: [{"weekday":1,"start_time":"09:00","end_time":"17:00"}, ...]
create or replace function set_my_slots(p_slots jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from labour_profiles where user_id = uid) then
    raise exception 'register as labour first';
  end if;
  delete from labour_slots where user_id = uid;
  insert into labour_slots (user_id, weekday, start_time, end_time)
  select uid, (s->>'weekday')::int, (s->>'start_time')::time, (s->>'end_time')::time
    from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) s;
end;
$$;

create or replace function set_online(p_online boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update labour_profiles set is_online = coalesce(p_online, false) where user_id = current_uid();
  if not found then raise exception 'register as labour first'; end if;
end;
$$;

-- Labour edits travel radius after registration.
create or replace function set_max_travel(p_km int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if current_uid() is null then raise exception 'not signed in'; end if;
  if p_km is null or p_km not between 1 and 50 then raise exception 'travel must be 1-50 km'; end if;
  update labour_profiles set max_travel_km = p_km where user_id = current_uid();
  if not found then raise exception 'register as labour first'; end if;
end;
$$;

-- Insert (p_id null) or update own address. Default flag moves; first address is default.
create or replace function upsert_address(
  p_id bigint, p_label text, p_kind text, p_address_line text, p_landmark text,
  p_lat float8, p_lng float8, p_is_default boolean
) returns saved_addresses
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  a   saved_addresses;
  def boolean := coalesce(p_is_default, false);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid) then
    raise exception 'no profile; call ensure_profile first';
  end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'label required'; end if;
  if coalesce(trim(p_address_line), '') = '' then raise exception 'address required'; end if;
  if coalesce(p_kind, 'other') not in ('home','work','other') then raise exception 'bad kind'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'location required';
  end if;
  if p_id is not null then
    perform 1 from saved_addresses where id = p_id and user_id = uid for update;
    if not found then raise exception 'not allowed'; end if;
  end if;
  -- no other address yet -> this one is the default
  if not exists (select 1 from saved_addresses where user_id = uid and id is distinct from p_id) then
    def := true;
  end if;
  if def then
    update saved_addresses set is_default = false
     where user_id = uid and is_default and id is distinct from p_id;
  end if;

  if p_id is null then
    insert into saved_addresses (user_id, label, kind, address_line, landmark, lat, lng, is_default)
    values (uid, trim(p_label), coalesce(p_kind, 'other'), trim(p_address_line), nullif(trim(p_landmark), ''),
            p_lat, p_lng, def)
    returning * into a;
  else
    update saved_addresses
       set label = trim(p_label), kind = coalesce(p_kind, 'other'), address_line = trim(p_address_line),
           landmark = nullif(trim(p_landmark), ''), lat = p_lat, lng = p_lng,
           is_default = def or is_default  -- unsetting needs another address set as default
     where id = p_id
    returning * into a;
  end if;
  return a;
end;
$$;

-- Delete own address. If it was default, the newest remaining one becomes default.
create or replace function delete_address(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  was boolean;
begin
  delete from saved_addresses where id = p_id and user_id = uid returning is_default into was;
  if not found then raise exception 'not allowed'; end if;
  if was then
    update saved_addresses set is_default = true
     where id = (select id from saved_addresses where user_id = uid order by created_at desc, id desc limit 1);
  end if;
end;
$$;

-- p_address_id (own saved address) overrides p_lat/p_lng/p_address with that address.
create or replace function create_booking(
  p_skill text, p_work_date date, p_start time, p_end time,
  p_lat float8, p_lng float8, p_address text, p_note text, p_radius_km int default null,
  p_address_id bigint default null, p_preferred_labour text default null
) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid    text := current_uid();
  rad    int;
  rate   int;
  hours  numeric;
  bid    bigint;
  sa     saved_addresses;
begin
  perform expire_stale_assignments();
  if uid is null then raise exception 'not signed in'; end if;
  select coalesce(p_radius_km, default_radius_km) into rad from profiles where id = uid;
  if not found then raise exception 'no profile; call ensure_profile first'; end if;
  if rad not between 1 and 50 then raise exception 'radius must be 1-50 km'; end if;
  select hourly_rate into rate from skill_rates where skill = p_skill;
  if not found then raise exception 'unknown skill'; end if;
  if p_end = p_start then raise exception 'end must differ from start'; end if;  -- end < start = overnight
  if p_work_date < current_date then raise exception 'date is in the past'; end if;
  if p_address_id is not null then
    select * into sa from saved_addresses where id = p_address_id and user_id = uid;
    if not found then raise exception 'address not allowed'; end if;
    p_lat := sa.lat;
    p_lng := sa.lng;
    p_address := sa.address_line || coalesce(', ' || sa.landmark, '');
  end if;
  if p_lat is null or p_lng is null then raise exception 'location required'; end if;

  select extract(epoch from upper(r) - lower(r)) / 3600 into hours
    from shift_range(p_work_date, p_start, p_end) r;

  insert into bookings (user_id, skill, work_date, start_time, end_time, lat, lng, address, address_id, note,
                        radius_km, hourly_rate, est_amount)
  values (uid, p_skill, p_work_date, p_start, p_end, p_lat, p_lng, p_address, p_address_id, p_note,
          rad, rate, round(rate * hours)::int)
  returning id into bid;
  return assign_booking(bid, p_preferred_labour);
end;
$$;

-- Owner retries a no_match booking, optionally with a wider radius.
create or replace function retry_booking(p_booking_id bigint, p_radius_km int default null) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
begin
  perform expire_stale_assignments();
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.user_id is distinct from current_uid() then raise exception 'not allowed'; end if;
  if b.status <> 'no_match' then raise exception 'job is %', b.status; end if;
  if p_radius_km is not null and p_radius_km not between 1 and 50 then
    raise exception 'radius must be 1-50 km';
  end if;
  update bookings set radius_km = coalesce(p_radius_km, radius_km), status = 'searching'
   where id = b.id;
  return assign_booking(b.id);
end;
$$;

-- Labour accepts or rejects an assigned job. Reject -> next nearest labour.
create or replace function labour_respond(p_booking_id bigint, p_accept boolean) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  b   bookings;
begin
  perform expire_stale_assignments();
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.labour_id is distinct from uid then raise exception 'not your job'; end if;
  if b.status <> 'assigned' then raise exception 'job is %', b.status; end if;

  if p_accept then
    update bookings set status = 'accepted', accepted_at = now() where id = b.id returning * into b;
  else
    update bookings set rejected_by = array_append(rejected_by, uid),
                        labour_id = null, distance_km = null, status = 'searching'
     where id = b.id;
    b := assign_booking(b.id);
  end if;
  b.start_otp := null;  -- OTP is never shown to labour
  return b;
end;
$$;

-- Labour enters the customer's OTP to start an accepted job.
create or replace function start_job(p_booking_id bigint, p_otp text) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.labour_id is distinct from current_uid() then raise exception 'not your job'; end if;
  if b.status <> 'accepted' then raise exception 'job is %', b.status; end if;
  if b.otp_attempts >= 5 then raise exception 'too many attempts'; end if;
  -- Wrong OTP: no exception (it would roll back the counter). Returns the row still
  -- 'accepted' with otp_attempts + 1; the client treats status <> 'started' as wrong OTP.
  if b.start_otp is distinct from trim(p_otp) then
    update bookings set otp_attempts = otp_attempts + 1 where id = b.id returning * into b;
    b.start_otp := null;
    return b;
  end if;
  update bookings set status = 'started', started_at = now() where id = b.id returning * into b;
  b.start_otp := null;
  return b;
end;
$$;

-- Labour or the booking owner marks a started job done.
create or replace function complete_booking(p_booking_id bigint) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  b   bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or (b.labour_id is distinct from uid and b.user_id is distinct from uid and not is_admin()) then
    raise exception 'not allowed';
  end if;
  if b.status <> 'started' then raise exception 'job is %', b.status; end if;
  update bookings set status = 'done', done_at = now() where id = b.id returning * into b;
  update labour_profiles set jobs_done = jobs_done + 1 where user_id = b.labour_id;
  if b.user_id is distinct from uid and not is_admin() then b.start_otp := null; end if;
  return b;
end;
$$;

-- Owner cancels before 'started'; admin any time before done.
create or replace function cancel_booking(p_booking_id bigint, p_reason text default null) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  b   bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found then raise exception 'not allowed'; end if;
  if is_admin() then
    if b.status in ('done','cancelled') then raise exception 'job is %', b.status; end if;
  elsif b.user_id is distinct from uid then
    raise exception 'not allowed';
  elsif b.status not in ('searching','assigned','accepted','no_match') then
    raise exception 'job is %', b.status;
  end if;
  update bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason,
                      cancelled_by = uid
   where id = b.id returning * into b;
  return b;
end;
$$;

-- Owner rates a done job once; refreshes labour rating_avg/count.
create or replace function rate_booking(p_booking_id bigint, p_stars int, p_comment text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
begin
  select * into b from bookings where id = p_booking_id;
  if not found or b.user_id is distinct from current_uid() then raise exception 'not allowed'; end if;
  if b.status <> 'done' then raise exception 'job is %', b.status; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'stars must be 1-5'; end if;
  if exists (select 1 from ratings where booking_id = b.id) then raise exception 'already rated'; end if;
  insert into ratings (booking_id, user_id, labour_id, stars, comment)
  values (b.id, b.user_id, b.labour_id, p_stars, p_comment);
  update labour_profiles lp
     set rating_avg   = s.avg, rating_count = s.cnt
    from (select round(avg(stars), 2) avg, count(*)::int cnt from ratings where labour_id = b.labour_id) s
   where lp.user_id = b.labour_id;
end;
$$;

create or replace function my_jobs_summary() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  res json;
begin
  perform expire_stale_assignments();
  select json_build_object(
           'jobs_done',      lp.jobs_done,
           'earnings_month', coalesce((select sum(est_amount) from bookings
                                        where labour_id = uid and status = 'done'
                                          and done_at >= date_trunc('month', now())), 0),
           'rating_avg',     lp.rating_avg)
    into res
    from labour_profiles lp where lp.user_id = uid;
  if res is null then raise exception 'register as labour first'; end if;
  return res;
end;
$$;

create or replace function admin_set_labour_status(p_user_id text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_status not in ('pending','approved','rejected') then raise exception 'bad status'; end if;
  update labour_profiles
     set status      = p_status,
         approved_by = case when p_status = 'approved' then current_uid() end,
         approved_at = case when p_status = 'approved' then now() end
   where user_id = p_user_id;
  if not found then raise exception 'labour not found'; end if;
end;
$$;

create or replace function admin_set_rate(p_skill text, p_rate int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_rate is null or p_rate < 0 then raise exception 'bad rate'; end if;
  update skill_rates set hourly_rate = p_rate where skill = p_skill;
  if not found then raise exception 'unknown skill'; end if;
end;
$$;

-- Owner gets a fresh OTP (e.g. after 5 wrong tries); resets attempts.
create or replace function regen_otp(p_booking_id bigint) returns text
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.user_id is distinct from current_uid() then raise exception 'not allowed'; end if;
  if b.status not in ('assigned','accepted') then raise exception 'job is %', b.status; end if;
  update bookings set start_otp = new_otp(), otp_attempts = 0 where id = b.id returning * into b;
  return b.start_otp;
end;
$$;

-- Assigned labour backs out after accepting (before start). Counts, may flag, reassigns.
create or replace function labour_cancel(p_booking_id bigint, p_reason text default null) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  b   bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.labour_id is distinct from uid then raise exception 'not your job'; end if;
  if b.status <> 'accepted' then raise exception 'job is %', b.status; end if;
  update labour_profiles set cancel_count = cancel_count + 1,
                             flagged = flagged or cancel_count + 1 >= 3
   where user_id = uid;
  update bookings set rejected_by = array_append(rejected_by, uid), labour_cancel_reason = p_reason,
                      labour_id = null, distance_km = null, accepted_at = null, status = 'searching'
   where id = b.id;
  b := assign_booking(b.id);
  b.start_otp := null;
  return b;
end;
$$;

-- Owner reports the accepted labour did not come (15 min after start). Counts, may flag, reassigns.
create or replace function report_no_show(p_booking_id bigint) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.user_id is distinct from current_uid() then raise exception 'not allowed'; end if;
  if b.status <> 'accepted' then raise exception 'job is %', b.status; end if;
  if localtimestamp < b.work_date + b.start_time + interval '15 minutes' then
    raise exception 'too early: wait 15 min after start';
  end if;
  update labour_profiles set no_show_count = no_show_count + 1,
                             flagged = flagged or no_show_count + 1 >= 2
   where user_id = b.labour_id;
  update bookings set rejected_by = array_append(rejected_by, labour_id),
                      labour_id = null, distance_km = null, accepted_at = null, status = 'searching'
   where id = b.id;
  return assign_booking(b.id);
end;
$$;

-- Labour rates the booking owner once; refreshes profiles.owner_rating_avg/count.
create or replace function rate_owner(p_booking_id bigint, p_stars int, p_comment text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
begin
  select * into b from bookings where id = p_booking_id;
  if not found or b.labour_id is distinct from current_uid() then raise exception 'not allowed'; end if;
  if b.status <> 'done' then raise exception 'job is %', b.status; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'stars must be 1-5'; end if;
  if exists (select 1 from owner_ratings where booking_id = b.id) then raise exception 'already rated'; end if;
  insert into owner_ratings (booking_id, labour_id, user_id, stars, comment)
  values (b.id, b.labour_id, b.user_id, p_stars, p_comment);
  update profiles p
     set owner_rating_avg = s.avg, owner_rating_count = s.cnt
    from (select round(avg(stars), 2) avg, count(*)::int cnt from owner_ratings where user_id = b.user_id) s
   where p.id = b.user_id;
end;
$$;

-- A party of the booking reports the other party. Admin reads all reports.
create or replace function report_issue(p_booking_id bigint, p_reason text) returns reports
language plpgsql security definer set search_path = public as $$
declare
  uid text := current_uid();
  b   bookings;
  r   reports;
begin
  select * into b from bookings where id = p_booking_id;
  if not found or (b.user_id is distinct from uid and b.labour_id is distinct from uid) then
    raise exception 'not allowed';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason required'; end if;
  insert into reports (booking_id, reporter_id, against_id, reason)
  values (b.id, uid, case when uid = b.user_id then b.labour_id else b.user_id end, trim(p_reason))
  returning * into r;
  return r;
end;
$$;

create or replace function save_push_token(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if current_uid() is null then raise exception 'not signed in'; end if;
  if coalesce(trim(p_token), '') = '' then raise exception 'token required'; end if;
  insert into push_tokens (user_id, token) values (current_uid(), trim(p_token))
  on conflict (user_id) do update set token = excluded.token, updated_at = now();
end;
$$;

-- Tokens of the other party of a booking the caller is part of; admin gets both.
create or replace function push_targets(p_booking_id bigint) returns table (user_id text, token text)
language sql stable security definer set search_path = public as $$
  select t.user_id, t.token
    from bookings b
    join push_tokens t on t.user_id in (b.user_id, b.labour_id)
   where b.id = p_booking_id
     and (is_admin()
          or (b.user_id = current_uid() and t.user_id = b.labour_id)
          or (b.labour_id = current_uid() and t.user_id = b.user_id));
$$;

-- Admin sets/clears the flag. Clearing also resets the counters so it is not re-flagged at once.
create or replace function admin_set_flag(p_user_id text, p_flagged boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update labour_profiles
     set flagged       = coalesce(p_flagged, false),
         no_show_count = case when p_flagged then no_show_count else 0 end,
         cancel_count  = case when p_flagged then cancel_count  else 0 end
   where user_id = p_user_id;
  if not found then raise exception 'labour not found'; end if;
end;
$$;

create or replace function admin_set_setting(p_key text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if coalesce(trim(p_key), '') = '' then raise exception 'key required'; end if;
  insert into app_settings (key, value) values (trim(p_key), coalesce(p_value, ''))
  on conflict (key) do update set value = excluded.value;
end;
$$;

-- ---------------------------------------------------------------- RLS

alter table profiles        enable row level security;
alter table skill_rates     enable row level security;
alter table labour_profiles enable row level security;
alter table labour_slots    enable row level security;
alter table bookings        enable row level security;
alter table ratings         enable row level security;
alter table saved_addresses enable row level security;
alter table owner_ratings   enable row level security;
alter table push_tokens     enable row level security;
alter table reports         enable row level security;
alter table app_settings    enable row level security;
alter table admin_grants    enable row level security;

create policy admin_grants_select on admin_grants for select to authenticated
  using (user_id = current_uid() or is_admin());

create policy owner_ratings_select on owner_ratings for select to authenticated
  using (user_id = current_uid() or labour_id = current_uid() or is_admin());
create policy push_tokens_select on push_tokens for select to authenticated
  using (user_id = current_uid() or is_admin());
create policy reports_select on reports for select to authenticated
  using (reporter_id = current_uid() or is_admin());
create policy app_settings_select on app_settings for select to authenticated using (true);

-- Other parties' names/phones/ratings come only through bookings_view.
create policy profiles_select on profiles for select to authenticated
  using (id = current_uid() or is_admin());
create policy profiles_update on profiles for update to authenticated
  using (id = current_uid()) with check (id = current_uid());

create policy skill_rates_select on skill_rates for select to authenticated using (true);

create policy labour_profiles_select on labour_profiles for select to authenticated
  using (user_id = current_uid() or is_admin());

create policy labour_slots_select on labour_slots for select to authenticated
  using (user_id = current_uid() or is_admin());

create policy bookings_select on bookings for select to authenticated
  using (user_id = current_uid() or labour_id = current_uid() or is_admin());

create policy ratings_select on ratings for select to authenticated
  using (user_id = current_uid() or labour_id = current_uid() or is_admin());

-- Owner-only (admin may read). Clients only get select; writes go through the RPCs.
create policy saved_addresses_select on saved_addresses for select to authenticated
  using (user_id = current_uid() or is_admin());
create policy saved_addresses_insert on saved_addresses for insert to authenticated
  with check (user_id = current_uid());
create policy saved_addresses_update on saved_addresses for update to authenticated
  using (user_id = current_uid()) with check (user_id = current_uid());
create policy saved_addresses_delete on saved_addresses for delete to authenticated
  using (user_id = current_uid());

-- ---------------------------------------------------------------- view

-- Party details for one booking, gated per caller. Returns nothing if the caller
-- is not the owner, the assigned labour or admin. Phones only after accept;
-- OTP only to owner/admin.
create or replace function booking_extras(p_booking_id bigint)
returns table (labour_name text, labour_phone text, labour_rating numeric,
               user_name text, user_phone text, start_otp text, user_rating numeric)
language sql stable security definer set search_path = public as $$
  select l.name,
         case when b.status in ('accepted','started','done') then l.phone end,
         lp.rating_avg,
         u.name,
         case when b.status in ('accepted','started','done') then u.phone end,
         case when b.user_id = current_uid() or is_admin() then b.start_otp end,
         u.owner_rating_avg
    from bookings b
    left join profiles l         on l.id = b.labour_id
    left join labour_profiles lp on lp.user_id = b.labour_id
    left join profiles u         on u.id = b.user_id
   where b.id = p_booking_id
     and (b.user_id = current_uid() or b.labour_id = current_uid() or is_admin());
$$;

-- security_invoker: bookings RLS of the caller decides which rows appear.
create view bookings_view with (security_invoker = true) as
select b.id, b.user_id, b.skill, b.work_date, b.start_time, b.end_time, b.lat, b.lng,
       b.address, b.address_id, b.note, b.radius_km, b.status, b.labour_id, b.distance_km, b.rejected_by,
       b.hourly_rate, b.est_amount, x.start_otp, b.otp_attempts, b.labour_cancel_reason,
       b.assigned_at, b.accepted_at, b.started_at, b.done_at,
       b.cancelled_at, b.cancel_reason, b.cancelled_by, b.created_at,
       x.labour_name, x.labour_phone, x.labour_rating, x.user_name, x.user_phone, x.user_rating
  from bookings b
  left join lateral booking_extras(b.id) x on true;

-- ---------------------------------------------------------------- grants
-- Reads go through RLS; all writes go through RPCs, except a few own-profile columns.

grant usage on schema public to authenticated;
grant select on profiles, skill_rates, labour_profiles, labour_slots, ratings, saved_addresses,
                owner_ratings, push_tokens, reports, app_settings, admin_grants to authenticated;
-- every bookings column except start_otp (read it from bookings_view)
grant select (id, user_id, skill, work_date, start_time, end_time, lat, lng, address, address_id, note,
              radius_km, status, labour_id, distance_km, rejected_by, hourly_rate, est_amount,
              otp_attempts, labour_cancel_reason,
              assigned_at, accepted_at, started_at, done_at, cancelled_at, cancel_reason,
              cancelled_by, created_at) on bookings to authenticated;
grant update (name, phone, photo_url, lang) on profiles to authenticated;
grant select on bookings_view to authenticated;

revoke execute on all functions in schema public from public;
-- used by RLS policies and the view
grant execute on function current_uid()                                      to authenticated;
grant execute on function is_admin()                                         to authenticated;
grant execute on function booking_extras(bigint)                             to authenticated;
-- RPCs
grant execute on function ensure_profile(text, text)                         to authenticated;
grant execute on function my_workspaces()                                    to authenticated;
grant execute on function set_my_radius(int)                                 to authenticated;
grant execute on function register_labour(text, text, text, boolean, text[], int, float8, float8, text, int) to authenticated;
grant execute on function set_my_slots(jsonb)                                to authenticated;
grant execute on function set_online(boolean)                                to authenticated;
grant execute on function create_booking(text, date, time, time, float8, float8, text, text, int, bigint, text) to authenticated;
grant execute on function upsert_address(bigint, text, text, text, text, float8, float8, boolean) to authenticated;
grant execute on function delete_address(bigint)                            to authenticated;
grant execute on function set_max_travel(int)                               to authenticated;
grant execute on function retry_booking(bigint, int)                         to authenticated;
grant execute on function labour_respond(bigint, boolean)                    to authenticated;
grant execute on function start_job(bigint, text)                            to authenticated;
grant execute on function complete_booking(bigint)                           to authenticated;
grant execute on function cancel_booking(bigint, text)                       to authenticated;
grant execute on function rate_booking(bigint, int, text)                    to authenticated;
grant execute on function my_jobs_summary()                                  to authenticated;
grant execute on function admin_set_labour_status(text, text)                to authenticated;
grant execute on function admin_set_rate(text, int)                          to authenticated;
grant execute on function expire_stale_assignments()                         to authenticated;
grant execute on function regen_otp(bigint)                                  to authenticated;
grant execute on function labour_cancel(bigint, text)                        to authenticated;
grant execute on function report_no_show(bigint)                             to authenticated;
grant execute on function rate_owner(bigint, int, text)                      to authenticated;
grant execute on function report_issue(bigint, text)                         to authenticated;
grant execute on function save_push_token(text)                              to authenticated;
grant execute on function push_targets(bigint)                               to authenticated;
grant execute on function admin_set_flag(text, boolean)                      to authenticated;
grant execute on function admin_set_setting(text, text)                      to authenticated;
-- haversine_km, shift_range, new_otp, assign_booking stay internal.
