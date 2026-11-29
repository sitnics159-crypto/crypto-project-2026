import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCloudflareR2PutObject } from '../server/cloudflare-r2-s3-binding.mjs';

const config = {
  accountId: 'a'.repeat(32),
  accessKeyId: 'A'.repeat(32),
  secretAccessKey: 's'.repeat(40),
  bucket: 'cp2026-security-audit'
};

test('configures AWS SDK v3 for the account R2 endpoint and auto region', async () => {
  let clientConfig;
  let sentCommand;
  class FakeS3Client {
    constructor(value) { clientConfig = value; }
    async send(command) { sentCommand = command; return { ok: true }; }
  }
  class FakePutObjectCommand {
    constructor(input) { this.input = input; }
  }

  const binding = createCloudflareR2PutObject({
    ...config, S3Client: FakeS3Client, PutObjectCommand: FakePutObjectCommand
  });
  const input = {
    Bucket: config.bucket,
    Key: 'audit/v1/2026/11/29/event.json',
    Body: Buffer.from('{}'),
    ContentType: 'application/json',
    IfNoneMatch: '*'
  };
  assert.deepEqual(await binding.putObject(input), { ok: true });
  assert.equal(clientConfig.region, 'auto');
  assert.equal(clientConfig.endpoint, `https://${config.accountId}.r2.cloudflarestorage.com`);
  assert.deepEqual(clientConfig.credentials, {
    accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey
  });
  assert.deepEqual(sentCommand.input, input);
});

test('rejects wrong bucket and writes without conditional-create protection', async () => {
  class FakeS3Client { async send() { assert.fail('must not send'); } }
  class FakePutObjectCommand { constructor(input) { this.input = input; } }
  const binding = createCloudflareR2PutObject({
    ...config, S3Client: FakeS3Client, PutObjectCommand: FakePutObjectCommand
  });
  await assert.rejects(binding.putObject({ Bucket: 'other-bucket', IfNoneMatch: '*' }), /configured bucket/);
  await assert.rejects(binding.putObject({ Bucket: config.bucket }), /IfNoneMatch/);
});

test('rejects incomplete or malformed configuration before constructing a client', () => {
  class FakeS3Client { constructor() { assert.fail('client must not be constructed'); } }
  class FakePutObjectCommand {}
  for (const patch of [
    { accountId: 'not-an-account' },
    { accessKeyId: '' },
    { secretAccessKey: 'short' },
    { bucket: 'Invalid_Bucket' }
  ]) {
    assert.throws(() => createCloudflareR2PutObject({
      ...config, ...patch, S3Client: FakeS3Client, PutObjectCommand: FakePutObjectCommand
    }), TypeError);
  }
});
