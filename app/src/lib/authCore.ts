/**
 * Pure (no Expo imports) one-use OAuth verifier exchange guard, so it can be tested in Node.
 *
 * The browser result (signInWithGoogle) and the ustad://auth route can both deliver the same
 * neon_auth_session_verifier. The verifier is one-use on Neon's side, so a second GET would fail
 * and show a bogus error after a successful login. This shares one in-flight exchange per
 * verifier, remembers a few recent successes in memory only, and drops results that land after
 * a sign-out (reset) so a stale exchange cannot sign the user back in.
 */
export type Exchange<R> = {
  /** Network step: trade the verifier for a session. Must not persist anything. */
  request: (verifier: string) => Promise<R>;
  /** Persist the result. Only called if no reset() happened since the request started. */
  commit: (result: R) => Promise<void>;
  /** Undo a commit that finished after a reset() (sign-out raced the write). */
  discard?: () => Promise<void>;
};

export function createVerifierExchange<R>(ex: Exchange<R>, maxRemembered = 8) {
  let generation = 0;
  const inflight = new Map<string, Promise<boolean>>();
  const done: string[] = []; // FIFO, bounded by maxRemembered

  function remember(v: string) {
    done.push(v);
    while (done.length > maxRemembered) done.shift();
  }

  /** Resolves true when signed in by this verifier, false if a sign-out superseded it. */
  function complete(verifier: string): Promise<boolean> {
    if (done.includes(verifier)) return Promise.resolve(true);
    const existing = inflight.get(verifier);
    if (existing) return existing;
    const gen = generation;
    const p: Promise<boolean> = (async () => {
      const result = await ex.request(verifier);
      if (gen !== generation) return false;
      await ex.commit(result);
      if (gen !== generation) {
        await ex.discard?.();
        return false;
      }
      remember(verifier);
      return true;
    })().finally(() => {
      // Failures are not cached: a later call retries (Neon reports the real error if consumed).
      if (inflight.get(verifier) === p) inflight.delete(verifier);
    });
    inflight.set(verifier, p);
    return p;
  }

  /** Call on sign-out / account change: forget everything and invalidate in-flight exchanges. */
  function reset() {
    generation++;
    inflight.clear();
    done.length = 0;
  }

  return { complete, reset };
}
