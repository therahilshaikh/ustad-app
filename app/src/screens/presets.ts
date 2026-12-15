export const SHIFTS = [
  { key: 'shift_morning', icon: 'weather-sunny', start: '06:00', end: '14:00' },
  { key: 'shift_evening', icon: 'weather-sunset', start: '14:00', end: '22:00' },
  { key: 'shift_night', icon: 'weather-night', start: '22:00', end: '06:00' },
  { key: 'shift_full', icon: 'hours-24', start: '00:00', end: '23:59' },
] as const;

export const PRIVACY_URL = 'https://ustad.dpdns.org/privacy';
export const TERMS_URL = 'https://ustad.dpdns.org/terms';

export const WEEKDAYS = ['wd_0', 'wd_1', 'wd_2', 'wd_3', 'wd_4', 'wd_5', 'wd_6'];

export function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Whole hours between HH:MM times; end <= start means overnight. */
export function shiftHours(start: string, end: string) {
  const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  let d = m(end) - m(start);
  if (d <= 0) d += 24 * 60;
  return Math.ceil(d / 60);
}

export function hm(s?: string | null) {
  return s ? String(s).slice(0, 5) : '';
}
