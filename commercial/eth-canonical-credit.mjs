import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {recordReceipt} from './dual-channel-persistence.mjs';
import {verifyMainnetReceipt} from './mainnet-receipt-rpc.mjs';
// Internal staging ledger only; no subscription activation.
export async function installEthCredits(db){
 await db.query(`CREATE TABLE IF NOT EXISTS commercial_receipts.eth_credits (
 receipt_key text PRIMARY KEY REFERENCES commercial_receipts.inbox(receipt_key),
 amount numeric(36,0) NOT NULL CHECK(amount>0))`);
}
export async function reconcileEthCredit(pool,input,expectedRecipient,options={}){
 const snapshot=Object.freeze({channel:input.channel,currency:input.currency,chainId:input.chainId,reference:input.reference,amount:input.amount});
 const r=normalizeReceipt(snapshot);
 if(r.channel!=='ethereum')throw Error('Invalid channel');
 if(!await verifyMainnetReceipt(snapshot,expectedRecipient,options))return {status:'unverified'};
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await recordReceipt(db,snapshot);
  const result=await db.query('INSERT INTO commercial_receipts.eth_credits(receipt_key,amount) VALUES($1,$2) ON CONFLICT(receipt_key) DO NOTHING RETURNING receipt_key',[r.key,r.amount]);
  if(result.rowCount!==1){
   const prior=await db.query('SELECT amount::text FROM commercial_receipts.eth_credits WHERE receipt_key=$1',[r.key]);
   if(prior.rows[0]?.amount!==r.amount)throw Error('Conflicting credit');
  }
  await db.query('COMMIT');
  return {status:result.rowCount===1?'staged_credit':'already_staged'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
 finally{db.release();}
}
