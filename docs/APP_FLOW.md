# Ustad — product idea and end-to-end flow

A plain-language walkthrough of what Ustad is, who uses it, and what happens on screen and in the database at each step. Read `HANDOVER.md` for build status and `docs/workspace-contract.md` for the formal permission contract.

---

## 1. Idea in one line

Bakery owners in India book daily workers (Khari, Cake, cleaning) the same way they order groceries on a quick-commerce app: pick a time, a skill and an address, confirm, and pay the worker in cash when the job is done.

## 2. Problem Ustad solves

- Bakeries lose production when a worker doesn't turn up. Owners spend hours calling contacts or walking to nearby bakeries to borrow a Bhatti wala for the night shift.
- Workers find jobs through word of mouth. They miss paid shifts because nobody knows they are free today.
- Hiring agents in this market do not run software; they run phone books. Prices and promises are not transparent.

Ustad replaces the phone book with a short booking flow and a simple matching rule.

## 3. People

| Person | What they want | Workspace |
| --- | --- | --- |
| Bakery owner (small shop in Pune) | A specific skilled worker, today, for a 4–8 hour shift | Customer |
| Daily worker (Khari Mistri, Patre wala, cleaner) | Paid shifts near home that match the skills they actually have | Worker |
| Ustad operator (you, initially) | Approve workers, keep rates current, see bookings, handle complaints | Admin |

Everyone signs in with Google. There is no separate password.

## 4. Vocabulary

- **Workspace**: the role the user has in front of them right now. The database decides which workspaces an account is allowed to open. The device remembers the last valid choice.
- **Booking**: one shift request made by a customer. It has a skill, a time window, an address, a search radius and a status.
- **Worker registration**: a one-time form that creates a `labour_profiles` row. Status starts as `pending`; an admin promotes it to `approved`.
- **Admin grant**: a row in `admin_grants` that gives an account the admin workspace. Only inserted by the database owner, never by the app.

## 5. App surfaces

### 5.1 Login
One screen, one button: "Google se login". Opens a Chrome tab against Neon Auth, returns to `ustad://auth`, finishes the exchange on `/get-session`, stores the JWT.

### 5.2 Entry (`app/app/index.tsx`)
After login:
1. Calls `ensure_profile()` — creates a `profiles` row if missing, no overwrite.
2. Calls `my_workspaces()` — gets the allowed workspace list.
3. Reads the last remembered workspace for this account; falls back to onboarding if no valid choice remains.
4. Redirects to `/user`, `/labour` or `/admin`.

If any step fails, the screen shows a classified error (missing schema / not signed in / denied / service / unknown) with Retry and Logout.

### 5.3 Customer workspace (`app/app/user`)
Bottom tabs: Home, Bookings, Account.

**Home** is one scrolling form:
1. **Kahan chahiye** — pick a saved address or add a new one on a MapLibre map. A new address can be anywhere; booking for a Kharadi bakery while standing in Viman Nagar is expected.
2. **Kaunsa kaam** — department (Khari, Cake, General).
3. **Kaunsa worker** — specific skill inside the department.
4. **Kab** — Now, Today, Tomorrow or a date; then shift (Subah, Shaam, Raat, Pura din, or Abhi chahiye 2/4/8 h).
5. **Kitni door tak** — 2 / 5 / 10 / 15 / 20 km chips plus a custom number; default is the account's saved radius.
6. **Review** — chosen address, time, radius, hourly rate × hours, total estimate. Button says "Book".

After confirm, the Home sheet turns into a trip-style card:
- `searching` — "Nazdeeki worker dhundh rahe hain".
- `assigned` — worker name, rating, distance, big 4-digit start code (OTP), Call button.
- `accepted` — same card; Cancel and Report are visible.
- `started` — card shows elapsed time.
- `done` — rating sheet (1–5 stars + optional comment). "Isi worker ko phir bulao" option on the Bookings list.
- `no_match` — "Door tak dhundhein" bumps the radius to the next chip and tries again.

**Bookings** lists past and current bookings with their status pill. Tapping opens the detail with Cancel, Report, New code, Call, Rebook and Rate actions when valid.

**Account** reuses Settings (language, privacy, terms, support, logout).

### 5.4 Worker workspace (`app/app/labour`)
Two tabs: Jobs, Account.

**Jobs** is intentionally one screen that shifts focus based on what matters now:
- Big availability switch (online / offline) at the top. Offline workers are never assigned.
- **Next job** block shows, in priority order: a job in progress, a job waiting for the start code, a new offer. Shows shift time, bakery, address, distance and pay. The main action button (Accept, Enter code, Finish) is pinned to the bottom for one-thumb use.
- Below: your record (jobs done, this month's pay, rating, travel radius, shift days) plus other jobs today.
- Pending or rejected workers see a simple state screen with a Refresh button and support links.

**Account** is the same embedded settings screen as the customer side.

**Registration** is a separate form: name, phone, Aadhaar number with consent, skill picker grouped by department, experience slider, GPS "Meri location", max travel radius.

### 5.5 Admin workspace (`app/app/admin`)
Overview entry list:
- Approve workers — pending registrations with their declared skills and photo.
- Bookings — live and historical bookings, filterable.
- All workers — browsable list; status badge and flag indicator.

Secondary menu ("More"): Flagged workers, Reports, Rates (editable hourly rate per skill), Settings (support phone, support WhatsApp).

Admin never sees the customer booking or worker job flow unless they also pick that workspace; the admin screens do not grant any customer or worker ability.

## 6. End-to-end booking flow (happy path)

```
Customer                      Worker                     Database
--------                      ------                     --------
Tap Home → pick Kharadi       (online, waiting)          select from bookings / labour_profiles
Pick skill, time, radius      
Tap Book                      
                                                         create_booking()
                                                           - snapshot address/lat/lng
                                                           - find nearest eligible worker
                                                           - radius + max_travel_km + slot
                                                           - set status='assigned',
                                                             start_otp, est_amount
Show assigned card            Receive push "New job"     push_targets() fires
                              Tap Accept                 labour_respond(accept=true)
Show accepted card + call     Shows OTP entry
                              Enter 4-digit code         start_job(otp)
Show "Job started"            Shows timer               
                              Tap "Kaam khatam"          complete_booking()
Rating sheet → 1–5 stars                                 rate_booking(stars, comment)
                              Rating prompt              rate_owner(stars)
```

Each database step is enforced by Row Level Security and checks inside the SQL function; there is no client-side path that can skip them.

## 7. Matching rule

A booking's assigned worker is the nearest `labour_profiles` row that passes all of these at insert time:
- `status = 'approved'` and `flagged = false`.
- Has the skill in `skills` array.
- Has a `labour_slot` whose `[weekday, start_time, end_time]` covers the booking window, including overnight shifts from the previous day.
- `is_online = true`.
- Not already booked in the same window (no overlapping `assigned/accepted/started` row).
- Haversine distance ≤ `bookings.radius_km` and ≤ `labour_profiles.max_travel_km`.

Ties break on higher rating. If no row qualifies, the booking status becomes `no_match` and the customer can retry with a wider radius.

## 8. Edge cases we handle

- **Worker doesn't accept in time** — assignments older than 10 minutes expire, the worker is added to `rejected_by`, and the matcher runs again.
- **Worker cancels after accepting** — `labour_cancel()` reassigns and increments `cancel_count`; 3 cancels auto-flag the worker.
- **Worker no-show** — customer taps "Worker nahi aaya" after start+15 min: `report_no_show()` reassigns and increments `no_show_count`; 2 no-shows auto-flag.
- **Wrong start code** — `start_job` returns the row still `accepted` with `otp_attempts +1`; after 5 attempts raises `too many attempts`. Customer can generate a new code via `regen_otp()`.
- **Overnight shift (Raat 22:00–06:00)** — slot logic treats `end_time <= start_time` as crossing midnight.
- **Aadhaar re-use** — hashed in `labour_profiles.aadhaar_hash`; a second registration with the same number is rejected.

## 9. Data model (quick view)

| Table | Purpose |
| --- | --- |
| `profiles` | One row per signed-in account. No role column. |
| `admin_grants` | Explicit admin list; inserted by the database owner. |
| `labour_profiles` | Worker enrolment, Aadhaar hash, skills, online state, counters, rating. |
| `labour_slots` | Weekday availability windows. |
| `skill_rates` | Admin-editable hourly rate per skill. |
| `saved_addresses` | Customer address book with one default per account. |
| `bookings` | Lifecycle rows. `bookings_view` joins names and gates `start_otp` and phone visibility. |
| `ratings`, `owner_ratings` | Customer → worker and worker → customer feedback. |
| `reports` | Issue reports from either party. |
| `push_tokens` | Expo push tokens with cross-party read only via `push_targets()`. |
| `app_settings` | Support phone and WhatsApp number managed by admin. |

## 10. Privacy and trust

- Google sign-in only; the app never asks for a password.
- Aadhaar is stored as the last four digits plus a SHA-256 hash, after an explicit consent checkbox.
- Phones are hidden until a booking is `accepted`.
- The start code is visible only to the customer; the worker enters it.
- All writes go through SQL functions, and tables are read-only to the client; RLS filters rows per account.

## 11. Why these decisions

- **One Expo app, no web.** Workers already use Android phones; owners are comfortable on them too. A separate admin web would add a surface to secure and translate.
- **Neon Auth + Data API, no custom server.** Neon handles Google OAuth, JWT verification, PostgREST and RLS. Fewer moving parts to monitor.
- **MapLibre + OpenFreeMap.** Avoids Google Maps billing and credit-card setup; address search uses Photon (also free).
- **One screen per decision.** Low-literacy users need big targets, few words and icons that match the trade: chef hat for Mistri, fire for Bhatti wala, tray for Patre wala.
- **Hindi default with English toggle.** Owners and workers switch languages between themselves; the toggle is present on every screen.
- **Admin granted only in SQL.** Prevents a mis-tap or compromised account from escalating.

## 12. What this app is not

- Not a classified board: only the next eligible worker is shown, not a directory.
- Not a payroll system: payment is in cash on completion; we only record the agreed hourly rate and the shift duration.
- Not a BGV service: Aadhaar presence is a compliance checkbox, not an identity verification.
- Not an aggregator for multi-city franchises on day one. Scaling needs a service area list and support staffing per city.

## 13. Next product moves after the current release stabilises

- Recurring shifts and "book the same worker again" quick action.
- Instant notifications when a flagged worker is cleared or demoted.
- A lightweight owner web page for daily attendance reports, if demand grows.
- Workforce supply dashboard for admin (Pune supply by skill and slot).
