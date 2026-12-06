import {installEthCredits} from '../commercial/eth-canonical-credit.mjs';
import {installReceiptInbox} from '../commercial/dual-channel-persistence.mjs';
import {installCanonicalTonCredits} from '../commercial/ton-canonical-credit.mjs';
export async function initializeReceiptInbox({url=process.env.DATABASE_URL,localTest=false}={}){
 if(!url)return 'not_configured';
 let pool,db;
 try{
  const parsed=new URL(url);
  if(!['postgres:','postgresql:'].includes(parsed.protocol))return 'invalid_configuration';
  if(localTest&&url!=='postgres://test:test@127.0.0.1:5432/receipt_test')return 'invalid_configuration';
  for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl','uselibpqcompat'])parsed.searchParams.delete(k);
  const {Pool}=await import('pg');
  pool=new Pool({connectionString:parsed.toString(),ssl:localTest?false:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000});
  pool.on('error',()=>{});
  db=await pool.connect();
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(20261203,3)');
  await installReceiptInbox(db);
  await installCanonicalTonCredits(db);
  await installEthCredits(db);
  await db.query('SELECT receipt_key,amount FROM commercial_receipts.eth_credits LIMIT 0');
  await db.query('SELECT message_hash,receipt_key,recipient_transaction_hash,amount FROM commercial_receipts.ton_canonical_credits LIMIT 0');
  await db.query('SELECT receipt_key,channel,currency,amount,status FROM commercial_receipts.inbox LIMIT 0');
  await db.query('COMMIT');
  return 'ready';
 }catch{if(db)await db.query('ROLLBACK').catch(()=>{});return 'unavailable';}
 finally{if(db)db.release();if(pool)await pool.end().catch(()=>{});}
}
