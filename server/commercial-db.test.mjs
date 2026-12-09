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

test('probe reports only allowlisted failure categories and closes failed pools',async()=>{
 for(const [code,expected] of [['28P01','authentication_failed'],['42501','permission_denied'],['ENOTFOUND','dns_failure'],['ETIMEDOUT','timeout'],['ECONNRESET','connection_unavailable'],['CERT_HAS_EXPIRED','tls_verification_failed'],['private-value','unknown_failure']]){
  const events=[];let closed=false;
  class Pool {on(){} async query(){throw Object.assign(Error('private credential'),{code});} async end(){closed=true;}}
  assert.equal(await probeCommercialDatabase({url:'postgres://fixture:fixture@localhost/test',load:async()=>({Pool}),log:e=>events.push(e)}),'unavailable');
  assert.deepEqual(events,[{event:'commercial_database_probe_failure',code:expected}]);
  assert.equal(closed,true);
 }
});
