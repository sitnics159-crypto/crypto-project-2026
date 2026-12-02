import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import pg from 'pg';
import {createGoogleNonceStore} from './google-nonce.mjs';
const config={host:'localhost',user:'test',password:'test',database:'commercial_restore'};
const a=new pg.Client(config),b=new pg.Client(config);
const secret=randomBytes(32).toString('hex');
const other=randomBytes(32).toString('hex');
const hash=v=>createHash('sha256').update(v).digest();
await a.connect();
try{
 await b.connect();
 const x=createGoogleNonceStore(a),y=createGoogleNonceStore(b);
 assert.equal(await x.issue('invalid'),null);
 const n=await x.issue(secret);
 assert.match(n,/^[a-f0-9]{64}$/);
 assert.equal(await y.consume(other,n),false);
 const row=(await a.query('SELECT * FROM commercial.test_google_nonces WHERE nonce_hash=$1',[hash(n)])).rows[0];
 assert.deepEqual(row.browser_hash,hash(secret));
 assert.equal(row.expires_at-row.created_at,300000);
 assert.deepEqual((await Promise.all([x.consume(secret,n),y.consume(secret,n)])).sort(),[false,true]);
 assert.equal(await x.consume(secret,n),false);
 const expired=await x.issue(secret);
 assert.match(expired,/^[a-f0-9]{64}$/);
 await a.query("UPDATE commercial.test_google_nonces SET created_at=now()-interval '6 minutes',expires_at=now()-interval '1 minute' WHERE nonce_hash=$1",[hash(expired)]);
 assert.equal(await y.consume(secret,expired),false);
 console.log('Nonce concurrency, browser binding and expiry verified');
}finally{
 await a.query('DELETE FROM commercial.test_google_nonces WHERE browser_hash=$1',[hash(secret)]);
 await Promise.all([a.end(),b.end()]);
}
