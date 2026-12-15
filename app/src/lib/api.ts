import { getToken, getUserId } from './auth';

const BASE = (process.env.EXPO_PUBLIC_NEON_DATA_API_URL ?? '').replace(/\/$/, '');

export type Role = 'user' | 'labour' | 'admin';
export type LabourStatus = 'pending' | 'approved' | 'rejected';
export type BookingStatus = 'searching' | 'assigned' | 'accepted' | 'done' | 'cancelled' | 'no_match';

export interface Profile {
  id: string;
  name: string | null;
  phone: string | null;
  photo_url: string | null;
  role: Role | null;
  lang: 'hi' | 'en' | null;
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
  created_at: string;
  // from bookings_view
  labour_name?: string | null;
  labour_phone?: string | null;
  user_name?: string | null;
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
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();
  if (!token) throw new ApiError(401, 'Not signed in');
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = JSON.parse(text).message ?? text;
    } catch {}
    throw new ApiError(res.status, msg);
  }
  return (text ? JSON.parse(text) : null) as T;
}

const rpc = <T = void>(name: string, args: object = {}) =>
  req<T>(`/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });

const enc = encodeURIComponent;
async function uid(): Promise<string> {
  const id = await getUserId();
  if (!id) throw new ApiError(401, 'Not signed in');
  return id;
}

// ---- me ----
export async function getMe(): Promise<{ profile: Profile; labour?: LabourProfile }> {
  // ensure_profile (db agent) creates the profile row on first login
  await rpc('ensure_profile').catch((e) => {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
  });
  const id = await uid();
  const [profile] = await req<Profile[]>(`/profiles?id=eq.${enc(id)}&select=*`);
  if (!profile) throw new ApiError(404, 'Profile not found');
  let labour: LabourProfile | undefined;
  if (profile.role === 'labour') {
    [labour] = await req<LabourProfile[]>(`/labour_profiles?user_id=eq.${enc(id)}&select=*`);
  }
  return { profile, labour };
}

export const setMyRole = (role: 'user' | 'labour') => rpc('set_my_role', { p_role: role });

export const registerLabour = (d: RegisterLabourInput) =>
  rpc('register_labour', {
    p_name: d.name,
    p_phone: d.phone,
    p_aadhaar: d.aadhaar,
    p_skills: d.skills,
    p_experience: d.experience,
    p_lat: d.lat,
    p_lng: d.lng,
    p_address: d.address,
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
  });
  return Array.isArray(r) ? r[0] : r;
}

export async function getMyBookings(): Promise<Booking[]> {
  return req<Booking[]>(`/bookings_view?user_id=eq.${enc(await uid())}&select=*&order=created_at.desc`);
}

// ---- labour ----
export async function getMyJobs(): Promise<Booking[]> {
  return req<Booking[]>(`/bookings_view?labour_id=eq.${enc(await uid())}&select=*&order=work_date,start_time`);
}
export const respondJob = (id: number, accept: boolean) =>
  rpc('labour_respond', { p_booking_id: id, p_accept: accept });
export const completeJob = (id: number) => rpc('complete_booking', { p_booking_id: id });

// ---- admin ----
export const adminListLabour = (status?: LabourStatus) =>
  req<LabourProfile[]>(
    `/labour_profiles?${status ? `status=eq.${status}&` : ''}select=*,profiles(name,phone,photo_url)&order=status`,
  );
export const adminSetLabourStatus = (id: string, status: LabourStatus) =>
  rpc('admin_set_labour_status', { p_user_id: id, p_status: status });
export const adminListBookings = () => req<Booking[]>(`/bookings_view?select=*&order=created_at.desc&limit=200`);
