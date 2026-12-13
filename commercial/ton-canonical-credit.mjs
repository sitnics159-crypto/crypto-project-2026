import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {recordReceipt} from './dual-channel-persistence.mjs';
import {checkTonRecipientEvidence} from './ton-recipient-evidence.mjs';

// Separate staging ledger; not wired to production or subscription activation.
export async function installCanonicalTonCredits(db){
 await db.query(`CREATE TABLE IF NOT EXISTS commercial_receipts.ton_canonical_credits (
 message_hash text PRIMARY KEY CHECK(message_hash ~ '^[0-9a-f]{64}$'),
 receipt_key text NOT NULL UNIQUE REFERENCES commercial_receipts.inbox(receipt_key),
 recipient_transaction_hash text NOT NULL CHECK(recipient_transaction_hash ~ '^[0-9a-f]{64}$'),
 amount numeric(36,0) NOT NULL CHECK(amount>0))`);
 await db.query('CREATE UNIQUE INDEX IF NOT EXISTS ton_canonical_recipient_tx_unique ON commercial_receipts.ton_canonical_credits(recipient_transaction_hash)');
}
export async function reconcileCanonicalTonCredit(pool,input,{verifyEvidence,expectedOwner}={}){
 const snapshot=Object.freeze({channel:input.channel,currency:input.currency,network:input.network,reference:input.reference,amount:input.amount});
 const r=normalizeReceipt(snapshot);
 if(r.channel!=='ton')throw Error('Invalid channel');
 if(typeof verifyEvidence!=='function')return {status:'unverified'};
 // Only a server-owned verifier may supply evidence. No public route.
 const e=Object.freeze({...await verifyEvidence(snapshot)});
 if(!checkTonRecipientEvidence(snapshot,e,expectedOwner))return {status:'unverified'};
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await recordReceipt(db,snapshot);
  const result=await db.query(`INSERT INTO commercial_receipts.ton_canonical_credits
   (message_hash,receipt_key,recipient_transaction_hash,amount) VALUES($1,$2,$3,$4)
   ON CONFLICT(message_hash) DO NOTHING RETURNING message_hash`,[e.inboundMessageHash,r.key,e.recipientTransactionHash,r.amount]);
  if(result.rowCount!==1){
   const previous=await db.query('SELECT recipient_transaction_hash,amount::text FROM commercial_receipts.ton_canonical_credits WHERE message_hash=$1',[e.inboundMessageHash]);
   if(previous.rows[0]?.amount!==r.amount||previous.rows[0]?.recipient_transaction_hash!==e.recipientTransactionHash)throw Error('Conflicting canonical credit');
  }
  await db.query('COMMIT');
  return {status:result.rowCount===1?'credited':'already_credited'};
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
 finally{db.release();}
}
