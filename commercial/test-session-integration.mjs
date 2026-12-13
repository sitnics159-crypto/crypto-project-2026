import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {Client} from 'pg';
import {createTestSessionCheck} from './test-session-postgres.mjs';
const db=new Client({host:'localhost',user:'test',database:'commercial_restore'});
await db.connect();
try {
 await db.query('BEGIN');
 const {rows:[{id}]}=await db.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id');
 const token=randomBytes(32).toString('hex');
 const hash=createHash('sha256').update(token).digest();
 await db.query("INSERT INTO commercial.test_launch_subscriptions VALUES($1,'basic','active',now()-interval '1 hour',now()+interval '1 day')",[id]);
 await db.query("INSERT INTO commercial.test_customer_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[hash,id]);
 const check=createTestSessionCheck(db);
 assert.equal(await check(token,'advancedAnalytics'),true);
 assert.equal(await check(token,'corporateReports'),false);
 assert.equal(await check(randomBytes(32).toString('hex'),'advancedAnalytics'),false);
 await db.query("UPDATE commercial.test_launch_subscriptions SET status='cancelled' WHERE user_id=$1",[id]);
 assert.equal(await check(token,'advancedAnalytics'),false);
 await db.query("UPDATE commercial.test_launch_subscriptions SET status='active' WHERE user_id=$1",[id]);
 await db.query('UPDATE commercial.test_customer_sessions SET revoked_at=now() WHERE token_hash=$1',[hash]);
 assert.equal(await check(token,'advancedAnalytics'),false);
 console.log('Sandbox session lifecycle passed');
} finally {
 try {await db.query('ROLLBACK');} finally {await db.end();}
}
