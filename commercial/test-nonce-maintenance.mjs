import assert from 'node:assert/strict';
import { Client } from 'pg';
import { cleanupOnce, runMaintenance, maintenanceErrorCode } from './nonce-maintenance.mjs';
assert.equal(maintenanceErrorCode({code:'42501',message:'secret'}),'42501');
assert.equal(maintenanceErrorCode({code:'ETIMEDOUT'}),'ETIMEDOUT');
assert.equal(maintenanceErrorCode({code:'postgresql://secret',message:'secret'}),'unknown');
const admin = new Client({connectionString:process.env.TEST_DATABASE_URL});
await admin.connect();
try {
  await admin.query("CREATE ROLE nonce_maintenance_ci LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD 'ci-only-password'");
  await admin.query('GRANT commercial_test_nonce_cleanup TO nonce_maintenance_ci');
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.username = 'nonce_maintenance_ci'; url.password = 'ci-only-password';
  const connect = async () => { const c = new Client({connectionString:url.href}); await c.connect(); return c; };
  await admin.query("INSERT INTO commercial.test_google_nonces(nonce_hash,browser_hash,created_at,expires_at) VALUES(decode(repeat('ab',32),'hex'),decode(repeat('cd',32),'hex'),now()-interval '6 minutes',now()-interval '1 minute'),(decode(repeat('ef',32),'hex'),decode(repeat('cd',32),'hex'),now(),now()+interval '5 minutes')");
  const c = await connect();
  try {
    await assert.rejects(c.query('SELECT commercial.cleanup_test_google_nonces()'), {code:'42501'});
    await assert.rejects(c.query('SET ROLE commercial_test_nonce_runtime'), {code:'42501'});
    await assert.rejects(c.query('DELETE FROM commercial.test_google_nonces'), {code:'42501'});
    assert.equal(Number(await cleanupOnce(c)),1);
    assert.equal(Number(await cleanupOnce(c)),0);
  } finally { await c.end(); }
  const {rows} = await admin.query("SELECT count(*) AS n FROM commercial.test_google_nonces WHERE nonce_hash=decode(repeat('ef',32),'hex')");
  assert.equal(Number(rows[0].n),1);
  let attempts=0; const events=[];
  await runMaintenance({connect:async()=>{if(++attempts===1)throw Object.assign(Error('simulated outage'), {code:'ECONNREFUSED'});return connect();},sleep:async ms=>assert.equal(ms,900000),stopped:()=>attempts===2,log:e=>events.push(e)});
  assert.deepEqual(events.map(e=>e.event),['nonce_cleanup_failed','nonce_cleanup']);
  assert.deepEqual(events[0],{event:'nonce_cleanup_failed',stage:'connect',code:'ECONNREFUSED'});
} finally {
  await admin.query("DELETE FROM commercial.test_google_nonces WHERE nonce_hash IN (decode(repeat('ab',32),'hex'),decode(repeat('ef',32),'hex'))");
  await admin.query('DROP ROLE IF EXISTS nonce_maintenance_ci');
  await admin.end();
}
