/**
 * ALL auth lives here. Google login via Neon Auth (Managed Better Auth), browser flow only.
 *
 * VERIFIED 2026-12-15 against the live Neon Auth endpoint and the @neondatabase/auth SDK source:
 *   - POST /sign-in/social {provider, callbackURL, disableRedirect} -> {url}, and sets a
 *     `__Secure-neon-auth.session_challenge` cookie (kept by the native cookie jar).
 *     callbackURL must be on a trusted domain, else 403 INVALID_CALLBACKURL.
 *   - Neon ignores `idToken` (native Google picker) and always returns a browser URL, so there is
 *     no native-picker path.
 *   - After Google, Neon redirects to callbackURL?neon_auth_session_verifier=...; our page on
 *     ustad.dpdns.org forwards that to ustad://auth (app/auth.tsx).
 *   - The SDK finishes with GET /get-session?neon_auth_session_verifier=... (challenge cookie sent);
 *     the JWT for the Data API comes back in the `set-auth-jwt` response header.
 * ASSUMED: later refreshes work with GET /get-session using the session cookie (or the stored
 *   session token as Bearer) and again return `set-auth-jwt`.
 */
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { createVerifierExchange } from './authCore';

WebBrowser.maybeCompleteAuthSession();

const AUTH_URL = (process.env.EXPO_PUBLIC_NEON_AUTH_URL ?? '').replace(/\/$/, '');
// Neon Auth only accepts http(s) trusted domains, so Google returns to a web page on our
// domain (web-callback/) which bounces to APP_RETURN with the same query + hash.
const CALLBACK = process.env.EXPO_PUBLIC_AUTH_CALLBACK ?? 'https://ustad.dpdns.org/';
const APP_RETURN = 'ustad://auth';
const ORIGIN = 'https://ustad.dpdns.org';
const VERIFIER_PARAM = 'neon_auth_session_verifier';
const K_SESSION = 'ustad_session';
const K_JWT = 'ustad_jwt';
const K_WORKSPACE = 'ustad_workspace';  // owned by workspace.ts; cleared here on sign-out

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

type SessionResult = { jwt: string; token?: string };

/**
 * GET /get-session and return the JWT from `set-auth-jwt` (not stored). With a verifier this
 * completes the OAuth login; without one it refreshes using the session cookie / stored token.
 */
async function requestSession(verifier?: string): Promise<SessionResult> {
  const url = verifier ? `${AUTH_URL}/get-session?${VERIFIER_PARAM}=${encodeURIComponent(verifier)}` : `${AUTH_URL}/get-session`;
  const headers: Record<string, string> = { Origin: ORIGIN };
  const stored = await SecureStore.getItemAsync(K_SESSION);
  if (!verifier && stored) headers.Authorization = `Bearer ${stored}`;
  const res = await fetch(url, { headers, credentials: 'include' });
  const text = await res.text();
  if (!res.ok) throw new Error(`get-session ${res.status}: ${text.slice(0, 160)}`);
  const body = text ? JSON.parse(text) : null;
  if (!body?.session) throw new Error('Neon returned no session (login expired, try again)');
  const jwt = res.headers.get('set-auth-jwt');
  if (!jwt) throw new Error('Neon returned no JWT (set-auth-jwt header missing)');
  return { jwt, token: body.session.token ? String(body.session.token) : undefined };
}

async function storeSession(r: SessionResult): Promise<void> {
  if (r.token) await SecureStore.setItemAsync(K_SESSION, r.token);
  await SecureStore.setItemAsync(K_JWT, r.jwt);
}

async function clearStored(): Promise<void> {
  await SecureStore.deleteItemAsync(K_SESSION);
  await SecureStore.deleteItemAsync(K_JWT);
  await SecureStore.deleteItemAsync(K_WORKSPACE).catch(() => {});
}

async function fetchSession(): Promise<string> {
  const r = await requestSession();
  await storeSession(r);
  return r.jwt;
}

// Browser result and ustad://auth route may both deliver the same one-use verifier.
const verifierExchange = createVerifierExchange<SessionResult>({
  request: requestSession,
  commit: storeSession,
  discard: clearStored,
});

export async function signInWithGoogle(): Promise<boolean> {
  if (!AUTH_URL) throw new Error('EXPO_PUBLIC_NEON_AUTH_URL missing');
  const res = await fetch(`${AUTH_URL}/sign-in/social`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ provider: 'google', callbackURL: CALLBACK, disableRedirect: true }),
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`Neon sign-in ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const { url } = await res.json();
  const result = await WebBrowser.openAuthSessionAsync(url, APP_RETURN);
  // On Android the redirect usually reopens the app via the ustad://auth route instead of
  // resolving here; app/auth.tsx then calls completeSignInFromParams.
  if (result.type !== 'success') return false;
  return completeSignInFromParams(parseQuery(result.url));
}

/**
 * Finish login from the ustad://auth callback params. Safe to call twice (concurrently or not)
 * with the same verifier: one exchange is shared. Returns false if a sign-out superseded it.
 */
export async function completeSignInFromParams(q: Record<string, string>): Promise<boolean> {
  if (q.error) throw new Error(`Google/Neon error: ${q.error}`);
  const verifier = q[VERIFIER_PARAM];
  if (!verifier) throw new Error(`No ${VERIFIER_PARAM} in callback (params: ${Object.keys(q).join(',') || 'none'})`);
  const ok = await verifierExchange.complete(verifier);
  if (ok) emit(true);
  return ok;
}

export async function getToken(): Promise<string | null> {
  const jwt = await SecureStore.getItemAsync(K_JWT);
  if (!jwt) return null;
  if ((jwtClaims(jwt).exp ?? 0) * 1000 > Date.now() + 30_000) return jwt;
  try {
    return await fetchSession();
  } catch {
    await signOut();
    return null;
  }
}

export async function signOut(): Promise<void> {
  verifierExchange.reset(); // in-flight logins must not sign back in
  const session = await SecureStore.getItemAsync(K_SESSION);
  const headers: Record<string, string> = { Origin: ORIGIN };
  if (session) headers.Authorization = `Bearer ${session}`;
  fetch(`${AUTH_URL}/sign-out`, { method: 'POST', headers, credentials: 'include' }).catch(() => {});
  await clearStored();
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
