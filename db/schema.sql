-- Ustad App schema for Neon Postgres (Neon Auth + Data API).
-- Idempotent: safe to run again in the Neon SQL editor.

create extension if not exists pgcrypto;
create extension if not exists pg_session_jwt;  -- provides auth.user_id()

-- ---------------------------------------------------------------- tables

create table if not exists profiles (
  id         text primary key,                 -- auth.user_id()
  name       text,
  phone      text,
  photo_url  text,
  role       text check (role in ('user','labour','admin')),  -- null until onboarding
  lang       text not null default 'hi' check (lang in ('hi','en')),
  created_at timestamptz not null default now()
);

create table if not exists labour_profiles (
  user_id          text primary key references profiles(id) on delete cascade,
  aadhaar_last4    text not null,
  aadhaar_hash     text not null,
  skills           text[] not null default '{}',
  experience_years int not null default 0 check (experience_years >= 0),
  lat              float8,
  lng              float8,
  address          text,
  status           text not null default 'pending' check (status in ('pending','approved','rejected')),
  approved_by      text references profiles(id),
  approved_at      timestamptz,
  created_at       timestamptz not null default now()
);

create table if not exists labour_slots (
  id         bigint generated always as identity primary key,
  user_id    text not null references profiles(id) on delete cascade,
  weekday    int  not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_time time not null,
  end_time   time not null,              -- end < start = overnight (e.g. 22:00-06:00)
  constraint labour_slots_check check (end_time <> start_time)
);

create table if not exists bookings (
  id          bigint generated always as identity primary key,
  user_id     text not null references profiles(id) on delete cascade,
  skill       text not null,
  work_date   date not null,
  start_time  time not null,
  end_time    time not null,
  lat         float8 not null,
  lng         float8 not null,
  address     text,
  note        text,
  status      text not null default 'searching'
              check (status in ('searching','assigned','accepted','done','cancelled','no_match')),
  labour_id   text references profiles(id),
  distance_km float8,
  rejected_by text[] not null default '{}',     -- labour who said no; skipped on reassign
  created_at  timestamptz not null default now(),
  constraint bookings_check check (end_time <> start_time)   -- end < start = overnight
);

-- Migrate old "end > start" checks to allow overnight windows.
alter table labour_slots drop constraint if exists labour_slots_check;
alter table labour_slots add  constraint labour_slots_check check (end_time <> start_time);
alter table bookings     drop constraint if exists bookings_check;
alter table bookings     add  constraint bookings_check     check (end_time <> start_time);

-- ---------------------------------------------------------------- indexes

create unique index if not exists aadhaar_hash_uniq        on labour_profiles (aadhaar_hash);
create index if not exists labour_profiles_status_idx      on labour_profiles (status);
create index if not exists labour_profiles_skills_idx      on labour_profiles using gin (skills);
create index if not exists labour_slots_user_day_idx       on labour_slots (user_id, weekday);
create index if not exists bookings_user_idx               on bookings (user_id, created_at desc);
create index if not exists bookings_labour_date_idx        on bookings (labour_id, work_date);
create index if not exists bookings_status_idx             on bookings (status);

-- ---------------------------------------------------------------- helpers

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.user_id() and role = 'admin');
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

-- Pick nearest free approved labour for a booking and update it.
-- Sets status 'assigned' or 'no_match'. Internal; not granted to clients.
create or replace function assign_booking(p_booking_id bigint) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  b   bookings;
  pick record;
begin
  select * into b from bookings where id = p_booking_id for update;

  select lp.user_id, haversine_km(b.lat, b.lng, lp.lat, lp.lng) as km
    into pick
    from labour_profiles lp
   where lp.status = 'approved'
     and b.skill = any (lp.skills)
     and lp.lat is not null and lp.lng is not null
     and lp.user_id <> b.user_id
     and not (lp.user_id = any (b.rejected_by))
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
                        and o.status in ('assigned','accepted')
                        and o.work_date between b.work_date - 1 and b.work_date + 1
                        and shift_range(o.work_date, o.start_time, o.end_time)
                            && shift_range(b.work_date, b.start_time, b.end_time))
   order by km
   limit 1;

  if not found then
    update bookings set status = 'no_match', labour_id = null, distance_km = null
     where id = b.id returning * into b;
  else
    update bookings set status = 'assigned', labour_id = pick.user_id,
                        distance_km = round(pick.km::numeric, 2)::float8
     where id = b.id returning * into b;
  end if;
  return b;
end;
$$;

-- ---------------------------------------------------------------- RPCs

-- Create own profile on first login; fills name/photo if empty. Returns the row.
create or replace function ensure_profile(p_name text default null, p_photo text default null)
returns profiles
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
  p profiles;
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

create or replace function set_my_role(p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
  cur text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_role not in ('user','labour') then raise exception 'bad role'; end if;
  select role into cur from profiles where id = uid;
  if not found then raise exception 'no profile; call ensure_profile first'; end if;
  if cur is not null and cur <> 'user' then raise exception 'role already set'; end if;
  update profiles set role = p_role where id = uid;
end;
$$;

create or replace function register_labour(
  p_name text, p_phone text, p_aadhaar text, p_skills text[], p_experience int,
  p_lat float8, p_lng float8, p_address text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid  text := auth.user_id();
  digits text := regexp_replace(coalesce(p_aadhaar, ''), '\D', '', 'g');
  h    text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if length(digits) <> 12 then raise exception 'aadhaar must be 12 digits'; end if;
  if p_skills is null or cardinality(p_skills) = 0 then raise exception 'pick at least one skill'; end if;
  h := encode(digest(digits, 'sha256'), 'hex');
  if exists (select 1 from labour_profiles where aadhaar_hash = h and user_id <> uid) then
    raise exception 'aadhaar already registered';
  end if;

  insert into profiles (id, name, phone, role) values (uid, p_name, p_phone, 'labour')
  on conflict (id) do update
     set name  = excluded.name,
         phone = excluded.phone,
         role  = case when profiles.role = 'admin' then 'admin' else 'labour' end;

  insert into labour_profiles (user_id, aadhaar_last4, aadhaar_hash, skills, experience_years,
                               lat, lng, address, status, approved_by, approved_at)
  values (uid, right(digits, 4), h, p_skills, coalesce(p_experience, 0),
          p_lat, p_lng, p_address, 'pending', null, null)
  on conflict (user_id) do update
     set aadhaar_last4 = excluded.aadhaar_last4, aadhaar_hash = excluded.aadhaar_hash,
         skills = excluded.skills, experience_years = excluded.experience_years,
         lat = excluded.lat, lng = excluded.lng, address = excluded.address,
         status = 'pending', approved_by = null, approved_at = null;
end;
$$;

-- Replaces all own slots. p_slots: [{"weekday":1,"start_time":"09:00","end_time":"17:00"}, ...]
create or replace function set_my_slots(p_slots jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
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

create or replace function create_booking(
  p_skill text, p_work_date date, p_start time, p_end time,
  p_lat float8, p_lng float8, p_address text, p_note text
) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
  bid bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid) then
    raise exception 'no profile; call ensure_profile first';
  end if;
  if p_end = p_start then raise exception 'end must differ from start'; end if;  -- end < start = overnight
  if p_work_date < current_date then raise exception 'date is in the past'; end if;
  if p_lat is null or p_lng is null then raise exception 'location required'; end if;

  insert into bookings (user_id, skill, work_date, start_time, end_time, lat, lng, address, note)
  values (uid, p_skill, p_work_date, p_start, p_end, p_lat, p_lng, p_address, p_note)
  returning id into bid;
  return assign_booking(bid);
end;
$$;

-- Labour accepts or rejects an assigned job. Reject -> next nearest labour.
create or replace function labour_respond(p_booking_id bigint, p_accept boolean) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
  b bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or b.labour_id is distinct from uid then raise exception 'not your job'; end if;
  if b.status <> 'assigned' then raise exception 'job is %', b.status; end if;

  if p_accept then
    update bookings set status = 'accepted' where id = b.id returning * into b;
    return b;
  end if;

  update bookings set rejected_by = array_append(rejected_by, uid),
                      labour_id = null, distance_km = null, status = 'searching'
   where id = b.id;
  return assign_booking(b.id);
end;
$$;

-- Assigned labour or the booking owner marks an accepted job done.
create or replace function complete_booking(p_booking_id bigint) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
  b bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or (b.labour_id is distinct from uid and b.user_id <> uid and not is_admin()) then
    raise exception 'not allowed';
  end if;
  if b.status <> 'accepted' then raise exception 'job is %', b.status; end if;
  update bookings set status = 'done' where id = b.id returning * into b;
  return b;
end;
$$;

-- Booking owner cancels (extra, not in SPEC list).
create or replace function cancel_booking(p_booking_id bigint) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.user_id();
  b bookings;
begin
  select * into b from bookings where id = p_booking_id for update;
  if not found or (b.user_id <> uid and not is_admin()) then raise exception 'not allowed'; end if;
  if b.status in ('done','cancelled') then raise exception 'job is %', b.status; end if;
  update bookings set status = 'cancelled' where id = b.id returning * into b;
  return b;
end;
$$;

create or replace function admin_set_labour_status(p_user_id text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_status not in ('pending','approved','rejected') then raise exception 'bad status'; end if;
  update labour_profiles
     set status      = p_status,
         approved_by = case when p_status = 'approved' then auth.user_id() end,
         approved_at = case when p_status = 'approved' then now() end
   where user_id = p_user_id;
  if not found then raise exception 'labour not found'; end if;
end;
$$;

-- ---------------------------------------------------------------- RLS

alter table profiles        enable row level security;
alter table labour_profiles enable row level security;
alter table labour_slots    enable row level security;
alter table bookings        enable row level security;

-- profiles: own row, admin all, and the other party of a shared booking.
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated using (
  id = auth.user_id() or is_admin()
  or exists (select 1 from bookings b
              where (b.user_id = auth.user_id() and b.labour_id = profiles.id)
                 or (b.labour_id = auth.user_id() and b.user_id = profiles.id))
);
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update to authenticated
  using (id = auth.user_id()) with check (id = auth.user_id());

drop policy if exists labour_profiles_select on labour_profiles;
create policy labour_profiles_select on labour_profiles for select to authenticated
  using (user_id = auth.user_id() or is_admin());

drop policy if exists labour_slots_select on labour_slots;
create policy labour_slots_select on labour_slots for select to authenticated
  using (user_id = auth.user_id() or is_admin());

drop policy if exists bookings_select on bookings;
create policy bookings_select on bookings for select to authenticated
  using (user_id = auth.user_id() or labour_id = auth.user_id() or is_admin());

-- ---------------------------------------------------------------- views

-- Bookings + party names. security_invoker: bookings/profiles RLS of the caller applies.
drop view if exists bookings_view;
create view bookings_view with (security_invoker = true) as
select b.*,
       l.name  as labour_name,
       l.phone as labour_phone,
       u.name  as user_name
  from bookings b
  left join profiles l on l.id = b.labour_id
  left join profiles u on u.id = b.user_id;

-- ---------------------------------------------------------------- grants
-- Reads go through RLS; all writes go through RPCs, except a few profile columns.

grant usage on schema public to authenticated;
grant select on profiles, labour_profiles, labour_slots, bookings to authenticated;
revoke insert, update, delete on profiles, labour_profiles, labour_slots, bookings from authenticated;
grant update (name, phone, photo_url, lang) on profiles to authenticated;
grant select on bookings_view to authenticated;

revoke execute on all functions in schema public from public;
grant execute on function is_admin()                                         to authenticated;
grant execute on function haversine_km(float8, float8, float8, float8)       to authenticated;
grant execute on function shift_range(date, time, time)                      to authenticated;
grant execute on function ensure_profile(text, text)                         to authenticated;
grant execute on function set_my_role(text)                                  to authenticated;
grant execute on function register_labour(text, text, text, text[], int, float8, float8, text) to authenticated;
grant execute on function set_my_slots(jsonb)                                to authenticated;
grant execute on function create_booking(text, date, time, time, float8, float8, text, text) to authenticated;
grant execute on function labour_respond(bigint, boolean)                    to authenticated;
grant execute on function complete_booking(bigint)                           to authenticated;
grant execute on function cancel_booking(bigint)                             to authenticated;
grant execute on function admin_set_labour_status(text, text)                to authenticated;
-- assign_booking stays internal (no grant).
