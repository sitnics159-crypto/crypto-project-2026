import {readVerifiedMainnetReceipt} from './mainnet-receipt-rpc.mjs';
import {recordReceipt} from './dual-channel-persistence.mjs';

// Internal worker only. No public endpoint, automatic grants or production startup.
// The caller must authorize the invoice against the authenticated account.
// The reservation must be created by trusted server code before payment.
export async function settleReservedEthereum(pool, invoiceId, {fetcher=fetch}={}){
 if(typeof invoiceId!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invoiceId))throw Error('Invalid invoice');
 const q=await pool.query(`SELECT channel,asset,recipient,amount_atomic::text,expected_reference FROM commercial.live_invoice_reservations WHERE invoice_id=$1`,[invoiceId]);
 const r=q.rows[0];
 if(!r||r.channel!=='ethereum'||r.asset!=='ETH'||!/^0x[0-9a-f]{40}$/.test(r.recipient)||! /^[0-9a-f]{64}$/.test(r.expected_reference))return {status:'unverified'};
 const input=Object.freeze({channel:'ethereum',currency:'ETH',chainId:1,amount:r.amount_atomic,reference:'0x'+r.expected_reference});
 const evidence=await readVerifiedMainnetReceipt(input,r.recipient,{fetcher});
 if(!evidence)return {status:'unverified'};
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const lock=await db.query('SELECT id FROM commercial.invoices WHERE id=$1 FOR UPDATE',[invoiceId]);
  if(lock.rowCount!==1)throw Error('Invoice missing');
  const locked=await db.query('SELECT channel,asset,recipient,amount_atomic::text,expected_reference FROM commercial.live_invoice_reservations WHERE invoice_id=$1 FOR UPDATE',[invoiceId]);
  const current=locked.rows[0];
  if(!current||['channel','asset','recipient','amount_atomic','expected_reference'].some(k=>current[k]!==r[k]))throw Error('Reservation changed');
  const receipt=await recordReceipt(db,input);
  await db.query('INSERT INTO commercial_receipts.eth_credits(receipt_key,amount) VALUES($1,$2) ON CONFLICT(receipt_key) DO NOTHING',[receipt.receipt_key,input.amount]);
  const result=await db.query('SELECT commercial.activate_live_invoice($1,$2,$3,$4,$5) AS subscription_id',[invoiceId,receipt.receipt_key,r.expected_reference,evidence.recipient,evidence.paidAt]);
  if(!result.rows[0]?.subscription_id)throw Error('Settlement failed');
  await db.query('COMMIT');
  return {status:'settled',subscriptionId:result.rows[0].subscription_id};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
 finally{db.release();}
}
