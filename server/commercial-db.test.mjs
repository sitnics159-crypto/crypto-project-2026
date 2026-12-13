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
  assert.equal(await probeCommercialDatabase({url:'postgres://fixture:fixture@localhost/test',load:async()=>({Pool}),log:e=>events.push(e),sleep:async()=>{}}),'unavailable');
  assert.deepEqual(events,Array.from({length:['timeout','connection_unavailable'].includes(expected)?3:1},()=>({event:'commercial_database_probe_failure',code:expected})));
  assert.equal(closed,true);
 }
});

test('transient connection timeout recovers with fresh pools and bounded delays',async()=>{
 let opened=0,closed=0;const delays=[],events=[];
 class Pool {constructor(opts){opened++;assert.equal(opts.connectionTimeoutMillis,15000);assert.equal(opts.ssl.rejectUnauthorized,true);} on(){} async query(){if(opened<3)throw Error('timeout exceeded when trying to connect');return {rows:[{ready:1}]};} async end(){closed++;}}
 assert.equal(await probeCommercialDatabase({url:'postgres://fixture:fixture@localhost/test',load:async()=>({Pool}),sleep:async ms=>delays.push(ms),log:e=>events.push(e)}),'ready');
 assert.equal(opened,3);assert.equal(closed,3);assert.deepEqual(delays,[2000,4000]);assert.deepEqual(events.map(e=>e.code),['timeout','timeout']);
});
