import { randomBytes, createHash } from 'node:crypto';

// Sandbox primitives only. Never log or persist the plaintext token.
export function hashSessionToken(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    throw new TypeError('Invalid session token format');
  }
  return createHash('sha256').update(token, 'utf8').digest();
}

export function generateSessionToken() {
  const token = randomBytes(32).toString('hex');
  return { token, tokenHash: hashSessionToken(token) };
}
