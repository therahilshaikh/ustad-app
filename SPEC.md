# Ustad App – shared contract (all agents read this first)

Single Android app (Expo SDK latest, TypeScript, expo-router). No website. No custom server.
Stack: Neon Postgres + Neon Auth (Google sign-in, issues JWT) + Neon Data API (PostgREST-style REST, RLS enforced).
UI: react-native-paper (MD3), emoji as stickers (big, 40-64px), optional lottie-react-native for 2-3 animations only. Keep deps minimal.
Language: Hindi + English toggle (i18n via a tiny local dictionary, no i18n lib). Default Hindi.
Env (in `app/.env`, never commit): EXPO_PUBLIC_NEON_AUTH_URL, EXPO_PUBLIC_NEON_DATA_API_URL.

## Folder layout
```
db/schema.sql            -> owner: db agent
app/                     -> Expo project root (owner: core agent creates it)
  app/_layout.tsx, app/index.tsx (role router), app/login.tsx, app/onboarding.tsx   (core)
  app/labour/*.tsx       (screens agent)
  app/user/*.tsx         (screens agent)
  app/admin/*.tsx        (screens agent)
  src/lib/auth.ts        (core)  signInWithGoogle(), signOut(), getToken(), useSession()
  src/lib/api.ts         (core)  typed functions below
  src/lib/i18n.ts        (core)  t(key), useLang(), setLang('hi'|'en')
  src/lib/skills.ts      (core)  SKILLS list below
  src/theme.ts           (core)
  src/components/*       (core)  BigButton, StickerCard, Empty, StatusChip, SkillPicker
```

## Roles
`profiles.role` in ('user','labour','admin'). Everyone signs in with Google. New profile: onboarding asks "Kaam chahiye (labour) / Kaam karwana hai (user)". Admin is set manually in DB.
Labour status: 'pending' | 'approved' | 'rejected'. Only approved labour gets jobs.

## Skills (code -> hi / en / emoji), department
khari:  khari_mistri "Khari Mistri (Chef)" 👨‍🍳 | gulli "Gulli wala (Dough balls)" 🟤 | table "Table wala (Shaping)" 🧑‍🍳 | bhatti "Bhatti wala (Oven)" 🔥 | patre "Patre wala (Trays)" 🍽️
cake:   cake_mistri "Cake Mistri (Chef)" 🎂 | cake_helper "Cake Helper" 🧁
general: helper "General Helper" 🙋 | bathroom "Bathroom Safai" 🚽 | sweeping "Jhaadu-Pochha" 🧹
Departments: khari 🥐 "Khari", cake 🎂 "Cake", general 🧽 "General Kaam".

## Tables (db/schema.sql)
- profiles(id text pk = auth user id, name, phone, photo_url, role, lang, created_at)
- labour_profiles(user_id pk fk, aadhaar_last4 text, aadhaar_hash text, skills text[], experience_years int, lat float8, lng float8, address text, status text, approved_by, approved_at)
- labour_slots(id, user_id, weekday int 0-6, start_time time, end_time time)
- bookings(id, user_id, skill text, work_date date, start_time time, end_time time, lat, lng, address, note, status 'searching'|'assigned'|'accepted'|'done'|'cancelled'|'no_match', labour_id, distance_km, created_at)
Full Aadhaar is never stored: client sends it once to RPC which stores last4 + sha256 hash.

## RPC functions (called via Data API POST /rpc/<name>)
- register_labour(p_name, p_phone, p_aadhaar, p_skills text[], p_experience int, p_lat, p_lng, p_address) -> void (status pending)
- set_my_slots(p_slots jsonb [{weekday,start_time,end_time}]) -> void
- create_booking(p_skill, p_work_date, p_start, p_end, p_lat, p_lng, p_address, p_note) -> bookings row. Assigns nearest approved labour with skill, slot covering time on that weekday, no overlapping active booking (haversine). If none -> status 'no_match'.
- labour_respond(p_booking_id, p_accept bool) -> if reject, reassign to next nearest.
- complete_booking(p_booking_id)
- admin_set_labour_status(p_user_id, p_status) -> admin only
- set_my_role(p_role 'user'|'labour') -> only when current role null/user at onboarding
RLS: users see own rows; labour sees bookings assigned to them; admin sees all. Use auth.user_id() (Neon RLS helper) for current user.

## src/lib/api.ts signatures (screens use ONLY these)
getMe(): Promise<{profile, labour?}>
setMyRole(role), registerLabour(data), setMySlots(slots), getMySlots()
createBooking(data), getMyBookings()           // user
getMyJobs(), respondJob(id, accept), completeJob(id)   // labour
adminListLabour(status), adminSetLabourStatus(id, status), adminListBookings()

## UX rules
Big buttons, one action per screen, emoji on every card, max ~5 words per label, icons + color for status (🟡 pending, 🟢 approved, 🔴 rejected). Use expo-location for GPS (one tap "📍 Meri location"). Copy should be plain and short (avoid-ai-writing: no filler, no hype words).
