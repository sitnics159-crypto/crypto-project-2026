import test from 'node:test';
import assert from 'node:assert/strict';
import { probeCommercialDatabase } from './commercial-db.mjs';
test('missing configuration', async () => assert.equal(await probeCommercialDatabase({url:''}), 'not_configured'));
test('TLS verified and connection closed', async () => {
  let closed = false;
  class Pool {
    constructor(options) { assert.equal(options.ssl.rejectUnauthorized,true); assert.equal(new URL(options.connectionString).searchParams.has('sslmode'),false); }
    on() {}
    async query(sql) { assert.equal(sql,'SELECT 1 AS ready'); return {rows:[{ready:1}]}; }
    async end() { closed=true; }
  }
  assert.equal(await probeCommercialDatabase({url:'postgres://test:test@localhost/test?sslmode=require',load:async()=>({Pool})}), 'ready');
  assert.equal(closed,true);
});
test('failure is sanitized', async () => assert.equal(await probeCommercialDatabase({url:'postgres://localhost/test',load:async()=>{throw Error('secret');}}),'unavailable'));
