import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {recordReceipt} from './dual-channel-persistence.mjs';
// Internal reconciliation gate. No automatic credit until an independent recipient-side verifier exists.
export async function installTonCreditLedger(db){
 await db.query(`CREATE TABLE IF NOT EXISTS commercial_receipts.ton_credits (
 receipt_key text PRIMARY KEY REFERENCES commercial_receipts.inbox(receipt_key),
 amount numeric(36,0) NOT NULL CHECK(amount>0),
 credited_at timestamptz NOT NULL DEFAULT now())`);
}
export async function reconcileTonReceipt(pool,input,{verifyRecipientCredit}={}){
 const r=normalizeReceipt(input);
 if(r.channel!=='ton')throw Error('Invalid channel');
 // The verifier must be server-owned; never accept customer-supplied evidence or callbacks.
 if(typeof verifyRecipientCredit!=='function'||await verifyRecipientCredit(input)!==true)return {status:'unverified'};
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await recordReceipt(db,input);
  const result=await db.query(`INSERT INTO commercial_receipts.ton_credits(receipt_key,amount)
   VALUES($1,$2) ON CONFLICT(receipt_key) DO NOTHING RETURNING receipt_key`,[r.key,r.amount]);
  await db.query('COMMIT');
  return {status:result.rowCount===1?'credited':'already_credited'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
 finally{db.release();}
}
