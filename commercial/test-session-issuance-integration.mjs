import assert from 'node:assert/strict';
import { Client } from 'pg';
import { createTestSessionLifecycle } from './test-session-lifecycle.mjs';
import { createTestSessionCheck } from './test-session-postgres.mjs';
import { hashSessionToken } from './session-token.mjs';

const db = new Client({host:'localhost',user:'test',database:'commercial_restore'});
await db.connect();
try {
  await db.query('BEGIN');
  const {rows:[{id}]} = await db.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id');
  await db.query("INSERT INTO commercial.test_launch_subscriptions VALUES($1,'basic','active',now()-interval '1 hour',now()+interval '1 day')",[id]);
  const lifecycle = createTestSessionLifecycle({db,authenticate:async request=>request.verified ? {userId:id}:null});
  const check = createTestSessionCheck(db);
  assert.equal(await lifecycle.issue({userId:id}),null);
  const issued = await lifecycle.issue({verified:true});
  assert.ok(issued);
  const hash = hashSessionToken(issued.token);
  const {rows:[stored]} = await db.query('SELECT token_hash,user_id,extract(epoch from expires_at-created_at)::int AS ttl FROM commercial.test_customer_sessions WHERE token_hash=$1',[hash]);
  assert.deepEqual(stored.token_hash,hash);
  assert.equal(stored.user_id,id);
  assert.equal(stored.ttl,3600);
  assert.equal(await check(issued.token,'advancedAnalytics'),true);
  assert.equal(await check(issued.token,'corporateReports'),false);
  assert.equal(await lifecycle.revoke(issued.token),true);
  assert.equal(await lifecycle.revoke(issued.token),false);
  assert.equal(await check(issued.token,'advancedAnalytics'),false);
  const expired = await lifecycle.issue({verified:true});
  assert.ok(expired);
  await db.query("UPDATE commercial.test_customer_sessions SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE token_hash=$1",[hashSessionToken(expired.token)]);
  assert.equal(await check(expired.token,'advancedAnalytics'),false);
  console.log('Sandbox issuance, expiry and revocation passed');
} finally {
  try { await db.query('ROLLBACK'); } finally { await db.end(); }
}
