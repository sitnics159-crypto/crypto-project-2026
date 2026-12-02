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

For AWS SDK for JavaScript v3, `server/cloudflare-r2-s3-binding.mjs` now provides `createCloudflareR2PutObject`. Inject the `S3Client` and `PutObjectCommand` constructors from `@aws-sdk/client-s3`, plus the account ID, R2 Access Key ID, Secret Access Key, and bucket from a server-side secret manager. The binding configures `https://<account-id>.r2.cloudflarestorage.com`, region `auto`, and refuses writes unless they target the configured bucket with `IfNoneMatch: "*"`. It does not read environment variables itself, log credentials, add the AWS SDK dependency, or provision secrets. Keep this binding exclusively in server-side code.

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
node --test tests/cloudflare-r2-audit-adapter.test.mjs tests/cloudflare-r2-s3-binding.test.mjs
```

The tests use an in-memory conditional-write fake, generated Ed25519 keys, and a fake AWS SDK v3 client. They do not contact Cloudflare and do not prove live credentials, bucket policies, retention, or network behavior. A live R2 test remains a separate, explicitly opt-in operation and must only run against a designated test bucket.
