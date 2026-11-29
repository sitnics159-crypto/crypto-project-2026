# Cloudflare R2 audit adapter (staging component)

## Current scope

`server/cloudflare-r2-audit-adapter.mjs` is a server-side append-only storage adapter boundary. It:

- accepts a deliberately small audit-event schema (event type, outcome, timestamp, UUID event/request IDs, and optional SHA-256 references);
- signs the normalized record with an Ed25519 private key;
- writes a JSON envelope to a date-partitioned object key;
- requires the injected `putObject` implementation to send `IfNoneMatch: "*"`;
- converts conditional-write conflicts (HTTP 409/412) into `AuditConflictError`;
- verifies Ed25519 envelopes with a separately supplied public key.

Arbitrary payloads are intentionally not accepted. Do not place passwords, access tokens, API keys, wallet secrets, personal data, or raw user identifiers in audit records. Use opaque references or hashes where correlation is necessary.

## Storage binding contract

The adapter is transport-independent and does not instantiate an AWS SDK client itself. The caller must inject a server-only `putObject(input)` function backed by an S3-compatible client. It must preserve these fields exactly:

- `Bucket`
- `Key`
- `Body`
- `ContentType`
- `IfNoneMatch: "*"`

For AWS SDK for JavaScript v3, the intended binding is a `PutObjectCommand` sent through an `S3Client` configured with the account's R2 S3 endpoint, region `auto`, and R2 access credentials. This repository change does not add that SDK dependency or provision credentials.

## Security and operational limitations

- The signing private key must remain server-side and must never be sent to a browser, committed to Git, or written to logs.
- The verifier must obtain trusted public keys and key IDs through a separately controlled configuration.
- Conditional object creation prevents overwriting an existing event key. It does not by itself provide a globally ordered hash chain, trusted monotonic checkpoint, or protection against deletion by a sufficiently privileged bucket administrator.
- Bucket-level retention/Object Lock, lifecycle rules, versioning, access policies, credential scope, and recovery procedures must be configured and independently verified in Cloudflare before production use.
- The adapter currently has no read/list/restore path, no key-rotation registry, no chain-head coordination, no application authentication/authorization, and no live R2 integration test.
- A storage timeout can leave the caller uncertain whether the object was committed. Retrying the same event ID is safe from overwrite, but a 409/412 must be reconciled by a separately implemented read-and-verify path before the application treats the operation as confirmed.
- Do not expose this adapter through an unauthenticated HTTP route.

## Verification

Run:

```sh
node --test tests/cloudflare-r2-audit-adapter.test.mjs
```

The tests use an in-memory conditional-write fake and generated Ed25519 keys. They do not contact Cloudflare and do not prove the live R2 endpoint, credentials, retention policy, or network behavior.
