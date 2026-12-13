import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkNeonAccount, readLinkConfig } from '../scripts/link-neon-account.mjs';

const issuer = 'https://ep-test.neonauth.eu-west-1.aws.neon.tech/neondb/auth';
const subject = '00000000-0000-4000-8000-000000000001';
const userId = '00000000-0000-4000-8000-000000000002';
const input = { issuer, subject, userId };

function database(result = {}, rowCount = 1) {
  const calls = [];
  return {
    calls,
    async query(sql, args) {
      const command = sql.trim().split(/\s+/).slice(0, sql.startsWith('BEGIN') ? 3 : 1).join(' ');
      calls.push({ command, args });
      if (command === 'SELECT') return {
        rows: [{ verified: true, commercial_user: true, already_linked: false, conflict: false, ...result }]
      };
      return { rowCount };
    }
  };
}

test('preview uses a read-only transaction and makes no writes', async () => {
  const client = database();
  assert.equal(await linkNeonAccount(client, input), 'ready to link');
  assert.deepEqual(client.calls.map(call => call.command), ['BEGIN READ ONLY', 'SELECT', 'COMMIT']);
});

test('apply creates only a missing identity link and reruns safely', async () => {
  const client = database();
  assert.equal(await linkNeonAccount(client, { ...input, apply: true }), 'linked');
  assert.deepEqual(client.calls.map(call => call.command), ['BEGIN', 'SELECT', 'INSERT', 'COMMIT']);
  assert.deepEqual(client.calls[2].args, [issuer, subject, userId]);
  const already = database({ already_linked: true });
  assert.equal(await linkNeonAccount(already, { ...input, apply: true }), 'already linked');
  assert.equal(already.calls.some(call => call.command === 'INSERT'), false);
});

test('unverified users, missing users, conflicting links and concurrent writes roll back', async () => {
  for (const result of [{ verified: false }, { commercial_user: false }, { conflict: true }]) {
    const client = database(result);
    await assert.rejects(linkNeonAccount(client, { ...input, apply: true }));
    assert.deepEqual(client.calls.map(call => call.command), ['BEGIN', 'SELECT', 'ROLLBACK']);
  }
  const concurrent = database({}, 0);
  await assert.rejects(linkNeonAccount(concurrent, { ...input, apply: true }), /concurrently/);
  assert.deepEqual(concurrent.calls.map(call => call.command), ['BEGIN', 'SELECT', 'INSERT', 'ROLLBACK']);
});

test('connection config refuses cross-branch or cross-database identity linking', () => {
  const env = {
    NEON_AUTH_BASE_URL: issuer,
    COMMERCIAL_OPERATOR_DATABASE_URL: 'postgresql://operator:fixture@ep-test-pooler.eu-west-1.aws.neon.tech/neondb?sslmode=disable'
  };
  const config = readLinkConfig(env);
  assert.equal(config.issuer, issuer);
  assert.equal(new URL(config.database).searchParams.has('sslmode'), false);
  for (const url of [env.COMMERCIAL_OPERATOR_DATABASE_URL.replace('ep-test', 'ep-other'),
    env.COMMERCIAL_OPERATOR_DATABASE_URL.replace('/neondb?', '/another?')]) {
    assert.throws(() => readLinkConfig({ ...env, COMMERCIAL_OPERATOR_DATABASE_URL: url }), /same Neon endpoint/);
  }
});
