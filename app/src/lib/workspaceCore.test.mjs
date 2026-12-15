import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canOpen, homeFor, resolve, SAFE_RPCS } from './workspaceCore.ts';

const ws = (worker, admin = false) => ({
  user_id: 'u1',
  workspaces: [
    { key: 'customer', status: 'available' },
    { key: 'worker', status: worker, flagged: false, can_receive_jobs: worker === 'approved' },
    ...(admin ? [{ key: 'admin', status: 'granted' }] : []),
  ],
});

test('remembered choice only for same account and still allowed', () => {
  assert.equal(resolve(ws('approved'), { user_id: 'u1', key: 'worker' }), 'worker');
  assert.equal(resolve(ws('approved'), { user_id: 'u2', key: 'worker' }), null, 'account switch drops it');
  assert.equal(resolve(ws('approved'), { user_id: 'u1', key: 'admin' }), null, 'admin revoked');
  assert.equal(resolve(ws('approved', true), { user_id: 'u1', key: 'admin' }), 'admin');
  assert.equal(resolve(ws('not_registered'), { user_id: 'u1', key: 'worker' }), null);
  assert.equal(resolve(ws('approved'), null), null);
});

test('worker home depends on registration, not approval', () => {
  assert.equal(homeFor(ws('not_registered'), 'worker'), '/labour/register');
  assert.equal(homeFor(ws('pending'), 'worker'), '/labour');
  assert.equal(homeFor(ws('rejected'), 'worker'), '/labour');
  assert.equal(homeFor(ws('approved'), 'customer'), '/user');
});

test('route and push guards', () => {
  assert.equal(canOpen('/admin', ws('approved')), false);
  assert.equal(canOpen('/admin/x', ws('approved', true)), true);
  assert.equal(canOpen('/user?booking=4', ws('pending')), true);
  assert.equal(canOpen('/settings', null), true);
  assert.equal(canOpen('/labour', null), false);
  assert.equal(canOpen('https://evil.example', ws('approved', true)), false);
  assert.equal(canOpen('//evil.example', ws('approved', true)), false);
});

test('mutations are never in the replay list', () => {
  for (const m of ['create_booking', 'labour_respond', 'cancel_booking', 'start_job', 'register_labour', 'set_online'])
    assert.equal(SAFE_RPCS.has(m), false, m);
});
