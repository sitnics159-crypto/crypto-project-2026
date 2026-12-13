import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSessionLifecycle } from './test-session-lifecycle.mjs';
import { hashSessionToken } from './session-token.mjs';

const userId = '12345678-1234-4234-8234-123456789abc';
test('issue binds trusted identity and stores only digest; revoke binds digest', async () => {
  const calls = [];
  const expiresAt = new Date();
  const db = { query: async (sql, args) => {
    calls.push({sql,args});
    return {rowCount:1, rows:[{expires_at:expiresAt}]};
  }};
  const lifecycle = createTestSessionLifecycle({db, authenticate:async()=>({userId})});
  const issued = await lifecycle.issue({userId:'untrusted'});
  assert.match(issued.token,/^[a-f0-9]{64}$/);
  assert.equal(issued.expiresAt,expiresAt);
  assert.deepEqual(calls[0].args,[hashSessionToken(issued.token),userId]);
  assert.match(calls[0].sql,/interval '1 hour'/);
  assert.equal(await lifecycle.revoke(issued.token),true);
  assert.deepEqual(calls[1].args,[hashSessionToken(issued.token)]);
  assert.match(calls[1].sql,/revoked_at IS NULL/);
});
test('unverified identity and malformed tokens never reach database',async()=>{
  let calls=0;
  const db={query:async()=>{calls++;throw Error('unexpected');}};
  for(const authenticate of [undefined,async()=>null,async()=>({userId:'bad'}),async()=>{throw Error('auth');}]){
    const lifecycle=createTestSessionLifecycle({db,authenticate});
    assert.equal(await lifecycle.issue({userId}),null);
    assert.equal(await lifecycle.revoke('invalid'),false);
  }
  assert.equal(calls,0);
});
test('database failure or missing affected row fails closed',async()=>{
  for(const query of [async()=>{throw Error('database');},async()=>({rowCount:0,rows:[]})]){
    const lifecycle=createTestSessionLifecycle({db:{query},authenticate:async()=>({userId})});
    assert.equal(await lifecycle.issue({}),null);
    assert.equal(await lifecycle.revoke('a'.repeat(64)),false);
  }
});
