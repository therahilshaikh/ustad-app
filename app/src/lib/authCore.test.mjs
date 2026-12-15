import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVerifierExchange } from './authCore.ts';

// Fake transport: one-use verifiers like Neon, manually released requests, in-memory store.
function fake() {
  const used = new Set();
  const pending = [];
  const store = { jwt: null };
  const calls = { request: 0, commit: 0, discard: 0 };
  const ex = {
    request: (v) => {
      calls.request++;
      return new Promise((resolve, reject) => pending.push({ v, resolve, reject }));
    },
    commit: async (r) => { calls.commit++; store.jwt = r.jwt; },
    discard: async () => { calls.discard++; store.jwt = null; },
  };
  const release = (ok = true) => {
    const p = pending.shift();
    if (!ok) return p.reject(new Error('get-session 500'));
    if (used.has(p.v)) return p.reject(new Error('get-session 401: verifier used'));
    used.add(p.v);
    p.resolve({ jwt: `jwt-${p.v}` });
  };
  return { ex, release, store, calls, pending };
}

test('concurrent duplicates share one exchange', async () => {
  const f = fake();
  const x = createVerifierExchange(f.ex);
  const a = x.complete('v1');
  const b = x.complete('v1');
  assert.equal(a, b);
  f.release();
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.equal(f.calls.request, 1);
  assert.equal(f.store.jwt, 'jwt-v1');
});

test('sequential duplicate after success does not re-use the verifier', async () => {
  const f = fake();
  const x = createVerifierExchange(f.ex);
  const a = x.complete('v1');
  f.release();
  assert.equal(await a, true);
  assert.equal(await x.complete('v1'), true);
  assert.equal(f.calls.request, 1);
});

test('failure is not cached; retry makes a new request', async () => {
  const f = fake();
  const x = createVerifierExchange(f.ex);
  const a = x.complete('v1');
  f.release(false);
  await assert.rejects(a, /500/);
  const b = x.complete('v1');
  assert.equal(f.calls.request, 2);
  f.release();
  assert.equal(await b, true);
});

test('logout during request prevents stale sign-in', async () => {
  const f = fake();
  const x = createVerifierExchange(f.ex);
  const a = x.complete('v1');
  x.reset();
  f.release();
  assert.equal(await a, false);
  assert.equal(f.calls.commit, 0);
  assert.equal(f.store.jwt, null);
});

test('logout during commit discards the write', async () => {
  const f = fake();
  let x;
  const ex = { ...f.ex, commit: async (r) => { await f.ex.commit(r); x.reset(); } };
  x = createVerifierExchange(ex);
  const a = x.complete('v1');
  f.release();
  assert.equal(await a, false);
  assert.equal(f.calls.discard, 1);
  assert.equal(f.store.jwt, null);
});

test('reset forgets completed verifiers; memory is bounded', async () => {
  const f = fake();
  const x = createVerifierExchange(f.ex, 2);
  for (const v of ['a', 'b', 'c']) {
    const p = x.complete(v);
    f.release();
    await p;
  }
  assert.equal(f.calls.request, 3);
  const old = x.complete('a'); // evicted -> new request, which Neon rejects as used
  assert.equal(f.calls.request, 4);
  f.release();
  await assert.rejects(old, /used/);
  assert.equal(await x.complete('c'), true); // still remembered
  x.reset();
  x.complete('c').catch(() => {});
  assert.equal(f.calls.request, 5, 'reset cleared remembered verifiers');
  f.pending.length = 0;
});
