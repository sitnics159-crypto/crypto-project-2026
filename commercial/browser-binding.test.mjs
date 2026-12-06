import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createBrowserBinding} from './browser-binding.mjs';
test('signed binding, expiry and tampering',()=>{
 const key=randomBytes(32), store=createBrowserBinding(key);
 const {binding,cookie}=store.issue(1000);
 const header=cookie.split(';')[0];
 assert.match(binding,/^[a-f0-9]{64}$/);
 for(const flag of ['Path=/','Secure','HttpOnly','SameSite=Lax','Max-Age=300'])assert.ok(cookie.includes('; '+flag));
 assert.equal(store.verify(header,1000),binding);
 assert.equal(store.verify(header,1299),binding);
 assert.equal(store.verify(header,1300),null);
 assert.equal(store.verify(header,999),null);
 assert.equal(store.verify(header+'; '+header,1000),null);
 assert.equal(store.verify(header.replace(binding,'0'.repeat(64)),1000),null);
 assert.equal(store.verify(header.replace('.1300.','.1299.'),1000),null);
 assert.equal(createBrowserBinding(randomBytes(32)).verify(header,1000),null);
 assert.notEqual(store.issue(1000).binding,binding);
 for(const invalid of [null,undefined,'','__Host-crypto_oidc=bad','x'.repeat(8193)])assert.equal(store.verify(invalid,1000),null);
 assert.throws(()=>createBrowserBinding(Buffer.alloc(31)));
 // Cookie alone is reusable during its lifetime; nonce store enforces one-time use.
 assert.equal(store.verify(header,1001),binding);
});
