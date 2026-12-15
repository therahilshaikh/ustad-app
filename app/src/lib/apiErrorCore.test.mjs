import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyError, errorTag } from './apiErrorCore.ts';

test('missing rpc or table is a configuration error, not auth', () => {
  assert.equal(classifyError({ status: 404, code: 'PGRST202', serverMessage: 'Could not find the function' }), 'missing_schema');
  assert.equal(classifyError({ status: 404, code: '42883' }), 'missing_schema');
  assert.equal(classifyError({ status: 404, code: '42P01' }), 'missing_schema');
  assert.equal(classifyError({ status: 401, code: '42883' }), 'missing_schema');
});

test('only the exact not-signed-in raise counts as identity failure', () => {
  assert.equal(classifyError({ status: 401 }), 'unauthenticated');
  assert.equal(classifyError({ status: 400, code: 'P0001', serverMessage: 'not signed in' }), 'unauthenticated');
  assert.equal(classifyError({ status: 400, code: 'P0001', serverMessage: 'no profile; call ensure_profile first' }), 'unknown');
  assert.equal(classifyError({ status: 400, code: 'P0001', serverMessage: 'aadhaar already registered' }), 'unknown');
  assert.equal(classifyError({ status: 400, code: 'P0001' }), 'unknown');
});

test('permission and transient failures', () => {
  assert.equal(classifyError({ status: 403 }), 'denied');
  assert.equal(classifyError({ status: 400, code: '42501' }), 'denied');
  assert.equal(classifyError({ status: 0 }), 'service');
  assert.equal(classifyError({ status: 503 }), 'service');
  assert.equal(classifyError({ status: 500, code: 'XX000' }), 'service');
  assert.equal(classifyError({ status: 400 }), 'unknown');
});

test('tag never includes server text', () => {
  assert.equal(errorTag({ status: 404, code: 'PGRST202', serverMessage: 'secret' }), '404 PGRST202');
  assert.equal(errorTag({ status: 0 }), 'network');
  assert.equal(errorTag({ status: 400, code: 'eyJhbGciOi.bad token' }), '400');
});
