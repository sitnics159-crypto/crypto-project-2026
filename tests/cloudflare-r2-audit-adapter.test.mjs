import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import {
  AuditConflictError,
  createCloudflareR2AuditAdapter,
  sha256Reference,
  verifyAuditEnvelope
} from '../server/cloudflare-r2-audit-adapter.mjs';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const eventId = '123e4567-e89b-42d3-a456-426614174000';
const baseEvent = {
  eventId,
  occurredAt: '2026-11-29T10:00:00.000Z',
  eventType: 'audit.record-created',
  outcome: 'success',
  actorRefHash: 'a'.repeat(64),
  resourceRefHash: 'b'.repeat(64)
};

test('writes a signed audit envelope with a conditional immutable object key', async () => {
  const calls = [];
  const adapter = createCloudflareR2AuditAdapter({
    bucket: 'cp2026-security-audit',
    privateKey,
    keyId: 'audit-signing-2026-01',
    putObject: async input => calls.push(input)
  });

  const result = await adapter.append(baseEvent);
  assert.equal(result.status, 'stored');
  assert.equal(result.key, `audit/v1/2026/11/29/${eventId}.json`);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].Bucket, 'cp2026-security-audit');
  assert.equal(calls[0].IfNoneMatch, '*');
  assert.equal(calls[0].ContentType, 'application/json');
  assert.equal(verifyAuditEnvelope(result.envelope, publicKey), true);
  assert.deepEqual(JSON.parse(calls[0].Body.toString()).record, result.envelope.record);
});

test('does not overwrite an existing object and maps conditional conflicts', async () => {
  const adapter = createCloudflareR2AuditAdapter({
    bucket: 'cp2026-security-audit',
    privateKey,
    keyId: 'key-1',
    putObject: async () => {
      const error = new Error('precondition failed');
      error.$metadata = { httpStatusCode: 412 };
      throw error;
    }
  });
  await assert.rejects(adapter.append(baseEvent), AuditConflictError);
});

test('rejects malformed identifiers, event types, outcomes and reference hashes', async () => {
  const adapter = createCloudflareR2AuditAdapter({
    bucket: 'cp2026-security-audit',
    privateKey,
    keyId: 'key-1',
    putObject: async () => assert.fail('invalid event must not reach storage')
  });
  for (const patch of [
    { eventId: 'not-a-uuid' },
    { eventType: 'not valid' },
    { outcome: 'unknown' },
    { actorRefHash: 'raw-user-id' },
    { requestId: 'not-a-uuid' },
    { occurredAt: 'not-a-date' }
  ]) {
    await assert.rejects(adapter.append({ ...baseEvent, ...patch }), TypeError);
  }
});

test('signature verification detects record tampering', async () => {
  const adapter = createCloudflareR2AuditAdapter({
    bucket: 'cp2026-security-audit',
    privateKey,
    keyId: 'key-1',
    putObject: async () => {}
  });
  const { envelope } = await adapter.append(baseEvent);
  assert.equal(verifyAuditEnvelope(envelope, publicKey), true);
  assert.equal(verifyAuditEnvelope({
    ...envelope,
    signature: { ...envelope.signature, keyId: 'substituted-key-id' }
  }, publicKey), false);
  assert.equal(verifyAuditEnvelope({
    ...envelope,
    record: { ...envelope.record, outcome: 'denied' }
  }, publicKey), false);
});

test('hashes references without retaining the original value', () => {
  assert.match(sha256Reference('internal-subject-reference'), /^[0-9a-f]{64}$/);
  assert.throws(() => sha256Reference(''), TypeError);
});

test('requires an Ed25519 private key and a conditional-write function', () => {
  assert.throws(() => createCloudflareR2AuditAdapter({
    bucket: 'cp2026-security-audit', privateKey: {}, keyId: 'key-1', putObject: async () => {}
  }), /Ed25519/);
  assert.throws(() => createCloudflareR2AuditAdapter({
    bucket: 'cp2026-security-audit', privateKey, keyId: 'key-1'
  }), /putObject/);
});
