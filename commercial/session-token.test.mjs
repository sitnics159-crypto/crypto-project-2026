import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateSessionToken, hashSessionToken } from './session-token.mjs';

test('generated tokens are 32 random bytes encoded as lowercase hex', () => {
  const seen = new Set();
  for (let i = 0; i < 1024; i++) {
    const { token, tokenHash } = generateSessionToken();
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(tokenHash.length, 32);
    assert.ok(tokenHash.equals(createHash('sha256').update(token, 'utf8').digest()));
    assert.ok(!seen.has(token), 'duplicate generated token');
    seen.add(token);
  }
});
test('hash is deterministic and compatible with session lookup', () => {
  const token = 'a'.repeat(64);
  assert.deepEqual(hashSessionToken(token), createHash('sha256').update(token).digest());
  assert.notDeepEqual(hashSessionToken(token), hashSessionToken('b'.repeat(64)));
});
test('malformed tokens are rejected without echoing input', () => {
  for (const value of [null, undefined, 123, {}, '', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), 'a'.repeat(64)+'\n']) {
    assert.throws(() => hashSessionToken(value), { name: 'TypeError', message: 'Invalid session token format' });
  }
});
