/**
 * ALL auth lives here.
 *
 * VERIFIED (npm, 2026-12-15): @neondatabase/neon-js 0.9.0-beta and @neondatabase/auth 0.7.0-beta exist.
 *   Readmes show signIn.social({provider:'google'}) and getJWTToken() on top of Better Auth, but say
 *   nothing about React Native / Expo (they rely on browser redirects + cookies). So we do NOT use them.
 *
 * ASSUMED (check against your Neon Auth project, fix here only):
 *   1. POST {AUTH_URL}/sign-in/social {provider:'google', callbackURL} returns {url} (Better Auth style).
 *   2. callbackURL https://ustad.dpdns.org/ (trusted domain) receives the session params, and
 *      web-callback/index.html forwards them to ustad://auth.
 *   3. The redirect to ustad://auth carries a session token or verifier in the query
 *      (we accept `session_token`, `token`, or `neon_auth_session_verifier`).
 *   4. GET {AUTH_URL}/token with that session (Bearer, or verifier param) returns {token: <JWT>}
 *      (or a `set-auth-jwt` header) usable as Bearer for the Data API.
 *   5. JWT expiry read from `exp`; when expired we call /token again, else sign out.
 */
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { useEffect, useState } from 'react';

WebBrowser.maybeCompleteAuthSession();

const AUTH_URL = (process.env.EXPO_PUBLIC_NEON_AUTH_URL ?? '').replace(/\/$/, '');
// Neon Auth only accepts http(s) trusted domains, so Google returns to a web page on our
// domain (web-callback/) which bounces to APP_RETURN with the same query + hash.
const CALLBACK = process.env.EXPO_PUBLIC_AUTH_CALLBACK ?? 'https://ustad.dpdns.org/';
const APP_RETURN = 'ustad://auth';
const ORIGIN = 'https://ustad.dpdns.org';
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
const K_SESSION = 'ustad_session';
const K_JWT = 'ustad_jwt';

type Listener = (signedIn: boolean) => void;
const listeners = new Set<Listener>();
const emit = (v: boolean) => listeners.forEach((l) => l(v));

function parseQuery(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const q = url.split(/[?#]/).slice(1).join('&');
  q.split('&').forEach((p) => {
    const [k, v] = p.split('=');
    if (k) out[decodeURIComponent(k)] = decodeURIComponent(v ?? '');
  });
  return out;
}

function jwtClaims(jwt: string): { exp?: number; sub?: string } {
  try {
    const b = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(globalThis.atob(b));
  } catch {
    return {};
  }
}

// Session kinds: plain bearer token, 'v:<verifier>' (browser flow), or 'c:' = cookie held by
// the native cookie jar (Neon may only set the session as an HttpOnly cookie).
async function fetchJwt(session: string): Promise<string | null> {
  const isVerifier = session.startsWith('v:');
  const isCookie = session.startsWith('c:');
  const value = isVerifier ? session.slice(2) : session;
  const url = isVerifier
    ? `${AUTH_URL}/token?neon_auth_session_verifier=${encodeURIComponent(value)}`
    : `${AUTH_URL}/token`;
  const res = await fetch(url, {
    headers: isVerifier || isCookie ? { Origin: ORIGIN } : { Authorization: `Bearer ${value}`, Origin: ORIGIN },
    credentials: 'include',
  });
  if (!res.ok) return null;
  const header = res.headers.get('set-auth-jwt');
  const body = await res.json().catch(() => ({}));
  const jwt: string | undefined = body?.token ?? header ?? undefined;
  if (!jwt) return null;
  await SecureStore.setItemAsync(K_JWT, jwt);
  return jwt;
}

/** Find the session token in a Neon Auth response: bearer header, JSON body, or Set-Cookie. */
function extractSession(res: Response, body: any): string | null {
  const fromHeader = res.headers.get('set-auth-token');
  if (fromHeader) return fromHeader;
  if (typeof body?.token === 'string' && body.token) return body.token;
  if (typeof body?.session?.token === 'string') return body.session.token;
  const cookie = res.headers.get('set-cookie') ?? '';
  const m = cookie.match(/session_token=([^;,\s]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export async function signInWithGoogle(): Promise<boolean> {
  if (!AUTH_URL) throw new Error('EXPO_PUBLIC_NEON_AUTH_URL missing');
  if (GOOGLE_WEB_CLIENT_ID) return signInNative();
  return signInBrowser();
}

/**
 * Native Google account picker (same as other Android apps). The Google ID token is exchanged
 * with Neon Auth (Better Auth `idToken` sign-in). ASSUMED: Neon Auth's Google provider uses
 * the same Web client ID, so the token audience matches.
 */
async function signInNative(): Promise<boolean> {
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) return false;
  const idToken = res.data.idToken;
  if (!idToken) throw new Error('Google did not return an ID token');
  const r = await fetch(`${AUTH_URL}/sign-in/social`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ provider: 'google', idToken: { token: idToken } }),
    credentials: 'include',
  });
  if (!r.ok) throw new Error(`Neon sign-in ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
  const body = await r.json().catch(() => ({}));
  const found = extractSession(r, body);
  // Neon replied with an OAuth URL instead of a session: it doesn't accept native ID tokens,
  // so use the browser flow it does support.
  if (!found && body?.url) return signInBrowser();
  // Fall back to the cookie the native cookie jar just stored
  const session = found ?? 'c:';
  await SecureStore.setItemAsync(K_SESSION, session);
  if (!(await fetchJwt(session))) {
    const keys = Object.keys(body ?? {}).join(',');
    throw new Error(`No JWT from Neon Auth (session ${session === 'c:' ? 'cookie' : 'token'}; reply keys: ${keys || 'none'})`);
  }
  emit(true);
  return true;
}

async function signInBrowser(): Promise<boolean> {
  const res = await fetch(`${AUTH_URL}/sign-in/social`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ provider: 'google', callbackURL: CALLBACK, disableRedirect: true }),
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`Neon sign-in ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const { url } = await res.json();
  const result = await WebBrowser.openAuthSessionAsync(url, APP_RETURN);
  // On Android the redirect often reopens the app via the ustad://auth route instead of
  // resolving here; app/auth.tsx then calls completeSignInFromParams.
  if (result.type !== 'success') return false;
  return completeSignInFromParams(parseQuery(result.url));
}

/** Finish browser login from the ustad://auth callback params. Safe to call twice. */
export async function completeSignInFromParams(q: Record<string, string>): Promise<boolean> {
  const session =
    q.session_token || q.token || (q.neon_auth_session_verifier ? `v:${q.neon_auth_session_verifier}` : '');
  if (!session) throw new Error(`No session in callback (params: ${Object.keys(q).join(',') || 'none'})`);
  if ((await SecureStore.getItemAsync(K_SESSION)) === session && (await SecureStore.getItemAsync(K_JWT))) return true;
  await SecureStore.setItemAsync(K_SESSION, session);
  if (!(await fetchJwt(session))) throw new Error('Could not get JWT');
  emit(true);
  return true;
}

export async function getToken(): Promise<string | null> {
  const jwt = await SecureStore.getItemAsync(K_JWT);
  if (jwt && (jwtClaims(jwt).exp ?? 0) * 1000 > Date.now() + 30_000) return jwt;
  const session = await SecureStore.getItemAsync(K_SESSION);
  if (!session) return null;
  const fresh = await fetchJwt(session).catch(() => null);
  if (!fresh) {
    await signOut();
    return null;
  }
  return fresh;
}

export async function signOut(): Promise<void> {
  const session = await SecureStore.getItemAsync(K_SESSION);
  if (session && !session.startsWith('v:')) {
    const headers: Record<string, string> = { Origin: ORIGIN };
    if (!session.startsWith('c:')) headers.Authorization = `Bearer ${session}`;
    fetch(`${AUTH_URL}/sign-out`, { method: 'POST', headers, credentials: 'include' }).catch(() => {});
  }
  await SecureStore.deleteItemAsync(K_SESSION);
  await SecureStore.deleteItemAsync(K_JWT);
  if (GOOGLE_WEB_CLIENT_ID) GoogleSignin.signOut().catch(() => {});
  emit(false);
}

/** Current user id = JWT `sub` (same value as auth.user_id() in RLS). */
export async function getUserId(): Promise<string | null> {
  const jwt = await getToken();
  return jwt ? jwtClaims(jwt).sub ?? null : null;
}

export function useSession(): { loading: boolean; signedIn: boolean } {
  const [state, setState] = useState({ loading: true, signedIn: false });
  useEffect(() => {
    let alive = true;
    getToken().then((t) => alive && setState({ loading: false, signedIn: !!t }));
    const l: Listener = (v) => setState({ loading: false, signedIn: v });
    listeners.add(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  return state;
}
