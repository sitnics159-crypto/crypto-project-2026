import { createHash, sign, verify, randomUUID } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const EVENT_TYPE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+){1,5}$/;
const OUTCOMES = new Set(['success', 'failure', 'denied']);

export class AuditConflictError extends Error {
  constructor(message = 'An audit object with this event ID already exists') {
    super(message);
    this.name = 'AuditConflictError';
    this.code = 'AUDIT_OBJECT_EXISTS';
  }
}

function normalizeRecord(input, now) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Audit event must be an object');
  }
  const eventType = input.eventType;
  if (typeof eventType !== 'string' || eventType.length > 80 || !EVENT_TYPE.test(eventType)) {
    throw new TypeError('Invalid audit event type');
  }
  if (!OUTCOMES.has(input.outcome)) throw new TypeError('Invalid audit outcome');

  const eventId = input.eventId ?? randomUUID();
  if (typeof eventId !== 'string' || !UUID.test(eventId)) throw new TypeError('Invalid audit event ID');

  const occurredAt = input.occurredAt ?? new Date(now()).toISOString();
  if (typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt))) {
    throw new TypeError('Invalid audit timestamp');
  }

  for (const field of ['actorRefHash', 'resourceRefHash']) {
    if (input[field] !== undefined && (typeof input[field] !== 'string' || !SHA256.test(input[field]))) {
      throw new TypeError(`Invalid ${field}`);
    }
  }
  if (input.requestId !== undefined && (typeof input.requestId !== 'string' || !UUID.test(input.requestId))) {
    throw new TypeError('Invalid audit request ID');
  }

  // Construct in a fixed order. Arbitrary payloads and secrets are deliberately excluded.
  return {
    schemaVersion: 1,
    eventId: eventId.toLowerCase(),
    occurredAt: new Date(occurredAt).toISOString(),
    eventType,
    outcome: input.outcome,
    ...(input.actorRefHash ? { actorRefHash: input.actorRefHash.toLowerCase() } : {}),
    ...(input.resourceRefHash ? { resourceRefHash: input.resourceRefHash.toLowerCase() } : {}),
    ...(input.requestId ? { requestId: input.requestId.toLowerCase() } : {})
  };
}

function signingBytes(record, keyId) {
  return Buffer.from(JSON.stringify({ keyId, record }), 'utf8');
}

export function verifyAuditEnvelope(envelope, publicKey) {
  if (!envelope || envelope.record?.schemaVersion !== 1 ||
      envelope.signature?.algorithm !== 'Ed25519' ||
      typeof envelope.signature.value !== 'string') return false;
  try {
    return verify(null, signingBytes(envelope.record, envelope.signature.keyId), publicKey, Buffer.from(envelope.signature.value, 'base64'));
  } catch {
    return false;
  }
}

/**
 * Create an append-only Cloudflare R2 adapter.
 *
 * putObject must perform an S3-compatible PutObject with IfNoneMatch: '*'.
 * Supply an AWS SDK v3 adapter, for example:
 *   putObject: input => s3.send(new PutObjectCommand(input))
 *
 * The private key must be an Ed25519 KeyObject. Never pass a browser/client key.
 */
export function createCloudflareR2AuditAdapter({
  bucket,
  putObject,
  privateKey,
  keyId,
  now = Date.now
} = {}) {
  if (typeof bucket !== 'string' || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new TypeError('Invalid R2 bucket name');
  }
  if (typeof putObject !== 'function') throw new TypeError('putObject function is required');
  if (!privateKey || privateKey.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('An Ed25519 private key is required');
  }
  if (typeof keyId !== 'string' || !/^[a-zA-Z0-9._-]{1,64}$/.test(keyId)) {
    throw new TypeError('Invalid signing key ID');
  }

  return Object.freeze({
    async append(input) {
      const record = normalizeRecord(input, now);
      const signature = sign(null, signingBytes(record, keyId), privateKey).toString('base64');
      const envelope = {
        record,
        signature: { algorithm: 'Ed25519', keyId, value: signature }
      };
      const body = Buffer.from(JSON.stringify(envelope) + '\n', 'utf8');
      const date = record.occurredAt.slice(0, 10).replaceAll('-', '/');
      const key = `audit/v1/${date}/${record.eventId}.json`;

      try {
        await putObject({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: 'application/json',
          IfNoneMatch: '*'
        });
      } catch (error) {
        if (error?.$metadata?.httpStatusCode === 412 ||
            error?.$metadata?.httpStatusCode === 409 ||
            error?.statusCode === 412 ||
            error?.statusCode === 409 ||
            error?.name === 'PreconditionFailed') {
          throw new AuditConflictError();
        }
        // Do not include provider errors or request data in logs or wrapped messages.
        throw new Error('Audit storage write failed', { cause: error });
      }

      return Object.freeze({ status: 'stored', bucket, key, eventId: record.eventId, envelope });
    }
  });
}

export function sha256Reference(value) {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError('Reference must be a non-empty string');
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
