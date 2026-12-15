import * as SecureStore from 'expo-secure-store';
import { createContext, createElement, ReactNode, useContext, useEffect, useState } from 'react';

export type Lang = 'hi' | 'en';

const dict: Record<string, Record<Lang, string>> = {
  appName: { hi: 'Ustad', en: 'Ustad' },
  loginGoogle: { hi: 'Google se login', en: 'Login with Google' },
  loginTagline: { hi: 'Bakery ka kaam, aasaan', en: 'Bakery work, made easy' },
  logout: { hi: 'Logout', en: 'Logout' },
  langToggle: { hi: 'English', en: 'हिंदी' },
  lang_toggle: { hi: 'English', en: 'हिंदी' },
  nothing_here: { hi: 'Abhi kuch nahi', en: 'Nothing yet' },
  loading: { hi: 'Ruko...', en: 'Loading...' },
  error: { hi: 'Kuch galat hua', en: 'Something went wrong' },
  retry: { hi: 'Phir try karo', en: 'Try again' },
  save: { hi: 'Save karo', en: 'Save' },
  saved: { hi: 'Save ho gaya', en: 'Saved' },
  next: { hi: 'Aage', en: 'Next' },
  back: { hi: 'Peeche', en: 'Back' },
  done: { hi: 'Ho gaya', en: 'Done' },
  cancel: { hi: 'Cancel', en: 'Cancel' },
  yes: { hi: 'Haan', en: 'Yes' },
  no: { hi: 'Nahi', en: 'No' },
  empty: { hi: 'Abhi kuch nahi', en: 'Nothing yet' },
  required: { hi: 'Yeh bharo', en: 'Fill this' },
  // onboarding
  chooseRole: { hi: 'Aap kya chahte ho?', en: 'What do you need?' },
  roleLabour: { hi: 'Kaam chahiye', en: 'I need work' },
  roleLabourSub: { hi: 'Main kaarigar hoon', en: 'I am a worker' },
  roleUser: { hi: 'Kaam karwana hai', en: 'I need workers' },
  roleUserSub: { hi: 'Meri bakery hai', en: 'I own a bakery' },
  // labour
  register: { hi: 'Register karo', en: 'Register' },
  name: { hi: 'Naam', en: 'Name' },
  phone: { hi: 'Phone number', en: 'Phone number' },
  aadhaar: { hi: 'Aadhaar number', en: 'Aadhaar number' },
  aadhaarNote: { hi: 'Sirf last 4 number rakhte hain', en: 'We keep only last 4 digits' },
  aadhaarInvalid: { hi: '12 number daalo', en: 'Enter 12 digits' },
  skills: { hi: 'Aapka kaam', en: 'Your skills' },
  experience: { hi: 'Kitne saal ka kaam', en: 'Years of experience' },
  address: { hi: 'Pata', en: 'Address' },
  myLocation: { hi: 'Meri location', en: 'My location' },
  locationDenied: { hi: 'Location ki permission do', en: 'Allow location' },
  locationSet: { hi: 'Location mil gayi', en: 'Location set' },
  slots: { hi: 'Kab free ho?', en: 'When are you free?' },
  addSlot: { hi: 'Time jodo', en: 'Add time' },
  removeSlot: { hi: 'Hatao', en: 'Remove' },
  from: { hi: 'Se', en: 'From' },
  to: { hi: 'Tak', en: 'To' },
  myJobs: { hi: 'Mere kaam', en: 'My jobs' },
  newJob: { hi: 'Naya kaam', en: 'New job' },
  accept: { hi: 'Haan, karunga', en: 'Accept' },
  reject: { hi: 'Nahi', en: 'Decline' },
  complete: { hi: 'Kaam pura', en: 'Mark done' },
  statusPending: { hi: 'Check ho raha hai', en: 'Under review' },
  statusApproved: { hi: 'Approved', en: 'Approved' },
  statusRejected: { hi: 'Reject hua', en: 'Rejected' },
  pendingMsg: { hi: 'Admin check karega', en: 'Admin will review' },
  rejectedMsg: { hi: 'Admin se baat karo', en: 'Contact admin' },
  // user
  bookWorker: { hi: 'Kaarigar bulao', en: 'Book a worker' },
  chooseSkill: { hi: 'Kaun sa kaam?', en: 'Which work?' },
  date: { hi: 'Tareekh', en: 'Date' },
  today: { hi: 'Aaj', en: 'Today' },
  tomorrow: { hi: 'Kal', en: 'Tomorrow' },
  time: { hi: 'Time', en: 'Time' },
  morning: { hi: 'Subah', en: 'Morning' },
  afternoon: { hi: 'Dopahar', en: 'Afternoon' },
  night: { hi: 'Raat', en: 'Night' },
  note: { hi: 'Kuch aur batana hai?', en: 'Any note?' },
  findWorker: { hi: 'Kaarigar dhundo', en: 'Find worker' },
  myBookings: { hi: 'Meri bookings', en: 'My bookings' },
  noMatch: { hi: 'Koi kaarigar nahi mila', en: 'No worker found' },
  workerFound: { hi: 'Kaarigar mil gaya', en: 'Worker found' },
  distance: { hi: 'Doori', en: 'Distance' },
  km: { hi: 'km', en: 'km' },
  call: { hi: 'Call karo', en: 'Call' },
  bSearching: { hi: 'Dhoond rahe hain', en: 'Searching' },
  bAssigned: { hi: 'Kaarigar ko bheja', en: 'Sent to worker' },
  bAccepted: { hi: 'Pakka', en: 'Confirmed' },
  bDone: { hi: 'Pura hua', en: 'Done' },
  bCancelled: { hi: 'Cancel', en: 'Cancelled' },
  bNoMatch: { hi: 'Nahi mila', en: 'No match' },
  // admin
  admin: { hi: 'Admin', en: 'Admin' },
  pendingLabour: { hi: 'Naye kaarigar', en: 'New workers' },
  approvedLabour: { hi: 'Approved kaarigar', en: 'Approved workers' },
  rejectedLabour: { hi: 'Reject kiye', en: 'Rejected' },
  approve: { hi: 'Approve', en: 'Approve' },
  allBookings: { hi: 'Sab bookings', en: 'All bookings' },
  // weekdays (0 = Sunday)
  wd0: { hi: 'Ravivar', en: 'Sun' },
  wd1: { hi: 'Somvar', en: 'Mon' },
  wd2: { hi: 'Mangal', en: 'Tue' },
  wd3: { hi: 'Budh', en: 'Wed' },
  wd4: { hi: 'Guru', en: 'Thu' },
  wd5: { hi: 'Shukra', en: 'Fri' },
  wd6: { hi: 'Shani', en: 'Sat' },
};

const KEY = 'ustad_lang';
let current: Lang = 'hi';
const subs = new Set<(l: Lang) => void>();

/** Missing keys return the key itself. Screens may add keys to `dict`. */
export function t(key: string, lang: Lang = current): string {
  return dict[key]?.[lang] ?? key;
}
export async function setLang(l: Lang) {
  current = l;
  subs.forEach((s) => s(l));
  await SecureStore.setItemAsync(KEY, l);
}
export const getLang = () => current;

type Ctx = { lang: Lang; t: (k: string) => string; setLang: (l: Lang) => Promise<void> };
const LangCtx = createContext<Ctx>({ lang: 'hi', t: (k) => t(k), setLang });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>(current);
  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((v) => {
      if (v === 'hi' || v === 'en') {
        current = v;
        setL(v);
      }
    });
    const s = (l: Lang) => setL(l);
    subs.add(s);
    return () => {
      subs.delete(s);
    };
  }, []);
  return createElement(LangCtx.Provider, { value: { lang, t: (k: string) => t(k, lang), setLang } }, children);
}

/** Current language; re-renders on change. Use with t(key). */
export const useLang = (): Lang => useContext(LangCtx).lang;
/** { lang, t, setLang } bound to current language. */
export const useI18n = () => useContext(LangCtx);
