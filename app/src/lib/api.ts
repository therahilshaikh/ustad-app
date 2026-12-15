import { getToken, getUserId } from './auth';
import { t } from './i18n';
import { SAFE_RPCS, type Workspaces } from './workspaceCore';
import { classifyError, errorTag, type ErrorKind } from './apiErrorCore';

const BASE = (process.env.EXPO_PUBLIC_NEON_DATA_API_URL ?? '').replace(/\/$/, '');

export type LabourStatus = 'pending' | 'approved' | 'rejected';
export type BookingStatus = 'searching' | 'assigned' | 'accepted' | 'started' | 'done' | 'cancelled' | 'no_match';

export interface Profile {
  id: string;
  name: string | null;
  phone: string | null;
  photo_url: string | null;
  lang: 'hi' | 'en' | null;
  default_radius_km?: number | null;
  created_at: string;
}
export interface LabourProfile {
  user_id: string;
  aadhaar_last4: string | null;
  skills: string[];
  experience_years: number | null;
  lat: number | null;
  lng: number | null;
  address: string | null;
  max_travel_km?: number | null;
  is_online?: boolean | null;
  rating_avg?: number | null;
  rating_count?: number | null;
  jobs_done?: number | null;
  no_show_count?: number | null;
  cancel_count?: number | null;
  flagged?: boolean | null;
  status: LabourStatus;
  approved_by: string | null;
  approved_at: string | null;
  profiles?: Pick<Profile, 'name' | 'phone' | 'photo_url'> | null;
}
export interface Slot {
  id?: number;
  weekday: number;
  start_time: string;
  end_time: string;
}
export interface Booking {
  id: number;
  user_id: string;
  skill: string;
  work_date: string;
  start_time: string;
  end_time: string;
  lat: number;
  lng: number;
  address: string | null;
  note: string | null;
  status: BookingStatus;
  labour_id: string | null;
  distance_km: number | null;
  radius_km?: number | null;
  hourly_rate?: number | null;
  est_amount?: number | null;
  start_otp?: string | null;
  otp_attempts?: number | null;
  address_id?: number | null;
  cancel_reason?: string | null;
  labour_cancel_reason?: string | null;
  created_at: string;
  // from bookings_view
  labour_name?: string | null;
  labour_phone?: string | null;
  labour_rating?: number | null;
  user_name?: string | null;
  user_phone?: string | null;
  user_rating?: number | null;
}
export interface RegisterLabourInput {
  name: string;
  phone: string;
  aadhaar: string;
  skills: string[];
  experience: number;
  lat: number;
  lng: number;
  address: string;
  consent: boolean;
  max_travel_km: number;
}
export interface CreateBookingInput {
  skill: string;
  work_date: string; // YYYY-MM-DD
  start: string; // HH:MM
  end: string;
  lat: number;
  lng: number;
  address: string;
  note?: string | null;
  radius_km: number;
  address_id?: number | null;
  preferred_labour?: string | null;
}
export type AddressKind = 'home' | 'work' | 'other';
export interface SavedAddress {
  id: number;
  user_id: string;
  label: string;
  kind: AddressKind;
  address_line: string;
  landmark: string | null;
  lat: number;
  lng: number;
  is_default: boolean;
  created_at: string;
}
export interface AddressInput {
  id?: number | null;
  label: string;
  kind: AddressKind;
  address_line: string;
  landmark?: string | null;
  lat: number;
  lng: number;
  is_default?: boolean;
}
export interface SkillRate {
  skill: string;
  hourly_rate: number;
}
export interface Report {
  id: number;
  booking_id: number;
  reporter_id: string;
  against_id: string | null;
  reason: string;
  created_at: string;
}
export type Settings = Record<string, string>;
export interface JobsSummary {
  jobs_done: number;
  earnings_month: number;
  rating_avg: number;
}

export class ApiError extends Error {
  /** `code`/`serverMessage` are the structured PostgREST fields, kept for classifyError. */
  constructor(public status: number, message: string, public code?: string, public serverMessage?: string) {
    super(message);
  }
}

/** i18n key and on-screen tag for a failure; non-API errors are treated as unknown. */
export function describeError(e: unknown): { kind: ErrorKind; key: string; tag: string } {
  if (!(e instanceof ApiError)) return { kind: 'unknown', key: 'err_unknown', tag: 'app' };
  const kind = classifyError(e);
  return { kind, key: `err_${kind}`, tag: errorTag(e) };
}

// Neon scales the compute to zero when idle; the first request after that can fail with a
// network error or 5xx while it wakes up, so those are retried with a short backoff.
// Only reads and SAFE_RPCS are replayed: a write may have landed before the failure and the
// RPCs have no idempotency key, so replaying could book or cancel twice.
const RETRY_STATUS = new Set([502, 503, 504, 520, 522, 524]);
const RETRY_DELAYS = [1500, 3000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function req<T>(path: string, init: RequestInit = {}, retry = !init.method || init.method === 'GET'): Promise<T> {
  const token = await getToken();
  if (!token) throw new ApiError(401, 'Not signed in');
  const tries = retry ? RETRY_DELAYS.length : 0;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (e: any) {
      if (attempt < tries) {
        await sleep(RETRY_DELAYS[attempt]);
        continue;
      }
      throw new ApiError(0, `Network error: ${e?.message ?? e}`);
    }
    if (RETRY_STATUS.has(res.status) && attempt < tries) {
      await sleep(RETRY_DELAYS[attempt]);
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      let msg = text;
      let code: string | undefined;
      let serverMessage: string | undefined;
      try {
        const j = JSON.parse(text);
        msg = [j.code, j.message].filter(Boolean).join(' ') || text;
        if (typeof j.code === 'string') code = j.code;
        if (typeof j.message === 'string') serverMessage = j.message.slice(0, 200);
      } catch {}
      throw new ApiError(res.status, msg.slice(0, 200), code, serverMessage);
    }
    return (text ? JSON.parse(text) : null) as T;
  }
}

const rpc = <T = void>(name: string, args: object = {}) =>
  req<T>(`/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) }, SAFE_RPCS.has(name));

const enc = encodeURIComponent;
const one = <T>(r: T | T[]): T => (Array.isArray(r) ? r[0] : r);

// bigint/numeric columns can arrive as strings; make them numbers.
const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
const NUM_KEYS = ['id', 'booking_id', 'address_id', 'distance_km', 'radius_km', 'hourly_rate', 'est_amount', 'otp_attempts',
  'labour_rating', 'user_rating', 'rating_avg', 'rating_count', 'jobs_done', 'no_show_count', 'cancel_count', 'max_travel_km'];
function norm<T>(r: T): T {
  if (!r || typeof r !== 'object') return r;
  const o: any = { ...r };
  for (const k of NUM_KEYS) if (k in o) o[k] = num(o[k]);
  return o;
}
const normAll = <T>(r: T[] | null): T[] => (r ?? []).map(norm);
const oneB = (r: Booking | Booking[]) => norm(one(r));

/** Every booking read goes through bookings_view (the table hides start_otp). */
const BOOKING_COLS = 'select=*';
const readBookings = (q: string) => req<Booking[]>(`/bookings_view?${q}${q ? '&' : ''}${BOOKING_COLS}`).then(normAll);
export const getBooking = async (id: number) => (await readBookings(`id=eq.${Number(id)}`))[0] ?? null;

// ---- push ----
/** Sends a short hi/en push to the other party of a booking. Never throws. */
async function sendPush(targets: { user_id: string; token: string }[], key: string, booking: Pick<Booking, 'id' | 'user_id'>) {
  const msgs = targets.filter((x) => !!x.token).map((x) => ({
    to: x.token,
    sound: 'default',
    title: t('appName', 'en'),
    body: `${t(key, 'hi')} / ${t(key, 'en')}`,
    data: { bookingId: Number(booking.id), url: x.user_id === booking.user_id ? `/user?booking=${Number(booking.id)}` : '/labour' },
  }));
  if (!msgs.length) return;
  await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(msgs),
  });
}
const pushTargets = (id: number) =>
  rpc<{ user_id: string; token: string }[]>('push_targets', { p_booking_id: id }).then((r) => r ?? []);
/** Push after an RPC (targets read after the change). */
function notifyAfter(b: Booking | null | undefined, key: string) {
  if (!b?.id) return;
  pushTargets(b.id).then((tg) => sendPush(tg, key, b)).catch(() => {});
}
/** Targets read before the change (the other party may be removed by it). */
const targetsBefore = (id: number) => pushTargets(id).catch(() => [] as { user_id: string; token: string }[]);
export const savePushToken = (token: string) => rpc('save_push_token', { p_token: token });
async function uid(): Promise<string> {
  const id = await getUserId();
  if (!id) throw new ApiError(401, 'Not signed in');
  return id;
}

// ---- me ----
export async function getMe(): Promise<{ profile: Profile; labour?: LabourProfile }> {
  // ensure_profile creates the profile row on first login. A 404 means the RPC is missing on the
  // server; let it surface instead of failing later with a misleading "Profile not found".
  await rpc('ensure_profile');
  const id = await uid();
  const [profile] = await req<Profile[]>(`/profiles?id=eq.${enc(id)}&select=*`);
  if (!profile) throw new ApiError(404, 'Profile not found');
  // Worker enrolment is independent of the open workspace, so always look it up.
  const [labour] = await req<LabourProfile[]>(`/labour_profiles?user_id=eq.${enc(id)}&select=*`);
  return { profile: norm(profile), labour: labour && norm(labour) };
}

/** Server-authorised workspaces for the signed-in account (docs/workspace-contract.md). */
export const getWorkspaces = () => rpc<Workspaces>('my_workspaces');

export const registerLabour = (d: RegisterLabourInput) =>
  rpc('register_labour', {
    p_name: d.name,
    p_phone: d.phone,
    p_aadhaar: d.aadhaar,
    p_consent: d.consent,
    p_skills: d.skills,
    p_experience: d.experience,
    p_lat: d.lat,
    p_lng: d.lng,
    p_address: d.address,
    p_max_travel_km: d.max_travel_km,
  });

export const setMySlots = (slots: Slot[]) =>
  rpc('set_my_slots', {
    p_slots: slots.map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time })),
  });

export async function getMySlots(): Promise<Slot[]> {
  return req<Slot[]>(`/labour_slots?user_id=eq.${enc(await uid())}&select=*&order=weekday,start_time`);
}

// ---- user ----
export async function createBooking(d: CreateBookingInput): Promise<Booking> {
  const r = await rpc<Booking | Booking[]>('create_booking', {
    p_skill: d.skill,
    p_work_date: d.work_date,
    p_start: d.start,
    p_end: d.end,
    p_lat: d.lat,
    p_lng: d.lng,
    p_address: d.address,
    p_note: d.note ?? null,
    p_radius_km: d.radius_km,
    p_address_id: d.address_id ?? null,
    p_preferred_labour: d.preferred_labour ?? null,
  });
  const b = oneB(r);
  if (b.status === 'assigned') notifyAfter(b, 'push_new_job');
  return b;
}

// ---- address book ----
export async function getAddresses(): Promise<SavedAddress[]> {
  return normAll(await req<SavedAddress[]>(
    `/saved_addresses?user_id=eq.${enc(await uid())}&select=*&order=is_default.desc,created_at.desc`,
  ));
}
export const upsertAddress = async (a: AddressInput) =>
  norm(one(
    await rpc<SavedAddress | SavedAddress[]>('upsert_address', {
      p_id: a.id ?? null,
      p_label: a.label,
      p_kind: a.kind,
      p_address_line: a.address_line,
      p_landmark: a.landmark ?? null,
      p_lat: a.lat,
      p_lng: a.lng,
      p_is_default: a.is_default ?? false,
    }),
  ));
export const deleteAddress = (id: number) => rpc('delete_address', { p_id: id });

export const setMyRadius = (km: number) => rpc('set_my_radius', { p_km: km });
export async function retryBooking(id: number, radiusKm: number) {
  const b = oneB(await rpc<Booking | Booking[]>('retry_booking', { p_booking_id: id, p_radius_km: radiusKm }));
  if (b.status === 'assigned') notifyAfter(b, 'push_new_job');
  return b;
}
export async function cancelBooking(id: number, reason: string) {
  const tg = await targetsBefore(id);
  const b = oneB(await rpc<Booking | Booking[]>('cancel_booking', { p_booking_id: id, p_reason: reason }));
  sendPush(tg, 'push_cancelled', b).catch(() => {});
  return b;
}
/** Customer: accepted worker did not come (15 min after start). Reassigns. */
export async function reportNoShow(id: number) {
  const b = oneB(await rpc<Booking | Booking[]>('report_no_show', { p_booking_id: id }));
  if (b.status === 'assigned') notifyAfter(b, 'push_new_job');
  return b;
}
/** Customer: new start code after too many wrong tries. */
export const regenOtp = (id: number) => rpc<string>('regen_otp', { p_booking_id: id });
export const reportIssue = (id: number, reason: string) => rpc('report_issue', { p_booking_id: id, p_reason: reason });
export async function getSettings(): Promise<Settings> {
  const r = await req<{ key: string; value: string }[]>('/app_settings?select=key,value');
  return Object.fromEntries((r ?? []).map((x) => [x.key, x.value ?? '']));
}
export const rateBooking = (id: number, stars: number, comment?: string | null) =>
  rpc('rate_booking', { p_booking_id: id, p_stars: stars, p_comment: comment ?? null });
export async function getMyRatedIds(): Promise<number[]> {
  const r = await req<{ booking_id: number }[]>(`/ratings?user_id=eq.${enc(await uid())}&select=booking_id`);
  return r.map((x) => Number(x.booking_id));
}
export const getRates = () => req<SkillRate[]>('/skill_rates?select=*&order=skill');

export async function getMyBookings(): Promise<Booking[]> {
  return readBookings(`user_id=eq.${enc(await uid())}&order=created_at.desc`);
}

// ---- labour ----
export async function getMyJobs(): Promise<Booking[]> {
  return readBookings(`labour_id=eq.${enc(await uid())}&order=work_date,start_time`);
}
export async function respondJob(id: number, accept: boolean) {
  const b = oneB(await rpc<Booking | Booking[]>('labour_respond', { p_booking_id: id, p_accept: accept }));
  if (accept) notifyAfter(b, 'push_accepted');
  return b;
}
export async function completeJob(id: number) {
  const b = oneB(await rpc<Booking | Booking[]>('complete_booking', { p_booking_id: id }));
  notifyAfter(b, 'push_done');
  return b;
}
/** Labour cancels after accepting (before start). Booking is reassigned. */
export async function labourCancel(id: number, reason: string) {
  const tg = await targetsBefore(id);
  const b = oneB(await rpc<Booking | Booking[]>('labour_cancel', { p_booking_id: id, p_reason: reason }));
  sendPush(tg, 'push_labour_cancelled', b).catch(() => {});
  return b;
}
export const rateOwner = (id: number, stars: number, comment?: string | null) =>
  rpc('rate_owner', { p_booking_id: id, p_stars: stars, p_comment: comment ?? null });
export async function getMyOwnerRatedIds(): Promise<number[]> {
  const r = await req<{ booking_id: number }[]>(`/owner_ratings?labour_id=eq.${enc(await uid())}&select=booking_id`);
  return r.map((x) => Number(x.booking_id));
}
export const setOnline = (online: boolean) => rpc('set_online', { p_online: online });
/** Wrong code returns the booking unchanged (status stays 'accepted'): treat as an error. */
export async function startJob(id: number, otp: string) {
  const b = oneB(await rpc<Booking | Booking[]>('start_job', { p_booking_id: id, p_otp: otp }));
  if (b.status !== 'started') throw new ApiError(400, 'wrong otp');
  notifyAfter(b, 'push_started');
  return b;
}
export const getJobsSummary = async () => one(await rpc<JobsSummary | JobsSummary[]>('my_jobs_summary'));
export const setMaxTravel = (km: number) => rpc('set_max_travel', { p_km: km });

// ---- admin ----
export const adminListLabour = (status?: LabourStatus) =>
  req<LabourProfile[]>(
    `/labour_profiles?${status ? `status=eq.${status}&` : ''}select=*,profiles(name,phone,photo_url)&order=status`,
  ).then(normAll);
export const adminListFlagged = () =>
  req<LabourProfile[]>(
    '/labour_profiles?or=(flagged.is.true,no_show_count.gt.0,cancel_count.gt.0)&select=*,profiles(name,phone,photo_url)&order=flagged.desc,no_show_count.desc',
  ).then(normAll);
export const adminSetFlag = (id: string, flagged: boolean) => rpc('admin_set_flag', { p_user_id: id, p_flagged: flagged });
export const adminListReports = () => req<Report[]>('/reports?select=*&order=created_at.desc&limit=200').then(normAll);
export const adminSetSetting = (key: string, value: string) => rpc('admin_set_setting', { p_key: key, p_value: value });
export const adminSetLabourStatus = (id: string, status: LabourStatus) =>
  rpc('admin_set_labour_status', { p_user_id: id, p_status: status });
export const adminSetRate = (skill: string, rate: number) => rpc('admin_set_rate', { p_skill: skill, p_rate: rate });
export const adminListBookings = () => readBookings('order=created_at.desc&limit=200');
