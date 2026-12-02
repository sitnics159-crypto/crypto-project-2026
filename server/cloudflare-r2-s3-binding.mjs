const ACCOUNT_ID = /^[0-9a-f]{32}$/i;
const ACCESS_KEY_ID = /^[A-Za-z0-9]{16,128}$/;
const BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

/**
 * Bind the audit adapter to Cloudflare R2 using an injected AWS SDK v3 client.
 * Credentials must come from a server-side secret manager or environment variables.
 * This module never reads process.env and never logs credential material.
 */
export function createCloudflareR2PutObject({
  S3Client,
  PutObjectCommand,
  accountId,
  accessKeyId,
  secretAccessKey,
  bucket
} = {}) {
  if (typeof S3Client !== 'function' || typeof PutObjectCommand !== 'function') {
    throw new TypeError('AWS SDK v3 S3Client and PutObjectCommand constructors are required');
  }
  if (typeof accountId !== 'string' || !ACCOUNT_ID.test(accountId)) {
    throw new TypeError('Invalid Cloudflare account ID');
  }
  if (typeof accessKeyId !== 'string' || !ACCESS_KEY_ID.test(accessKeyId)) {
    throw new TypeError('Invalid R2 access key ID');
  }
  if (typeof secretAccessKey !== 'string' || secretAccessKey.length < 32 || secretAccessKey.length > 256) {
    throw new TypeError('Invalid R2 secret access key');
  }
  if (typeof bucket !== 'string' || !BUCKET.test(bucket)) {
    throw new TypeError('Invalid R2 bucket name');
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey
    }
  });

  return Object.freeze({
    bucket,
    async putObject(input) {
      if (!input || input.Bucket !== bucket || input.IfNoneMatch !== '*') {
        throw new TypeError('R2 audit writes must target the configured bucket with IfNoneMatch="*"');
      }
      return client.send(new PutObjectCommand(input));
    },
    destroy() {
      client.destroy?.();
    }
  });
}
