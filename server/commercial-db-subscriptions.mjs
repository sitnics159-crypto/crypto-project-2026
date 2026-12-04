import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const migrations=['001_initial.sql','002_test_payments.sql','003_sandbox_activation.sql','004_test_ledger.sql','019_checkout_attempts.sql','027_sandbox_webhook_inbox.sql'];
export async function installSubscriptionSchema({url=process.env.DATABASE_URL,localTest=false,enableSandboxIdentity=process.env.COMMERCIAL_SANDBOX_IDENTITY_SCHEMA==='true'}={}){
 if(!url)return 'not_configured';
 let pool,db;
 try{
  const parsed=new URL(url);
  if(!['postgres:','postgresql:'].includes(parsed.protocol))return 'invalid_configuration';
  if(localTest&&url!=='postgres://test:test@127.0.0.1:5432/checkout_test')return 'invalid_configuration';
  for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl','uselibpqcompat'])parsed.searchParams.delete(k);
  const {Pool}=await import('pg');
  pool=new Pool({connectionString:parsed.toString(),ssl:localTest?false:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000});
  pool.on('error',()=>{});
  db=await pool.connect();
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(20261203,2)');
  await db.query('CREATE SCHEMA IF NOT EXISTS commercial_migration');
  await db.query('CREATE TABLE IF NOT EXISTS commercial_migration.applied (name text PRIMARY KEY, digest text NOT NULL)');
  if(localTest||enableSandboxIdentity){
   if(!(await db.query("SELECT 1 FROM pg_roles WHERE rolname='commercial_test_auditor'")).rowCount) await db.query('CREATE ROLE commercial_test_auditor NOLOGIN');
  }
  const selected=(localTest||enableSandboxIdentity)?[...migrations,'028_sandbox_payment_identity.sql','029_sandbox_payment_identity_guard.sql']:migrations;
  for(const name of selected){
   const original=await readFile(new URL('../commercial/migrations/'+name,import.meta.url),'utf8');
   const digest=createHash('sha256').update(original).digest('hex');
   const old=await db.query('SELECT digest FROM commercial_migration.applied WHERE name=$1',[name]);
   if(old.rowCount){if(old.rows[0].digest!==digest)throw Error('migration changed');continue;}
   const sql=original.replace(/^(?:\s*--[^\n]*\n)+/,'');
   const wrapped=/^\s*BEGIN;[\s\S]*COMMIT;\s*$/.test(sql);
   if(!wrapped && !['019_checkout_attempts.sql','027_sandbox_webhook_inbox.sql'].includes(name))throw Error('migration envelope');
   await db.query(wrapped?sql.replace(/^\s*BEGIN;/,'').replace(/COMMIT;\s*$/,''):original);
   await db.query('INSERT INTO commercial_migration.applied VALUES($1,$2)',[name,digest]);
  }
  await db.query('SELECT id,status FROM commercial.subscriptions LIMIT 0');
  if(localTest||enableSandboxIdentity)await db.query('SELECT external_payment_id FROM commercial.test_payments LIMIT 0');
  await db.query('COMMIT');
  return 'ready';
 }catch{if(db)await db.query('ROLLBACK').catch(()=>{});return 'unavailable';}
 finally{if(db)db.release();if(pool)await pool.end().catch(()=>{});}
}
