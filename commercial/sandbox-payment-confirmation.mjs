import {verifySandboxWebhook} from './sandbox-webhook-signature.mjs';
import {receiveSandboxWebhook} from './sandbox-webhook-inbox.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Sandbox only. Trusted server key, clock and dedicated test database pool.
// Never expose this protocol as a real provider endpoint.
export async function confirmSandboxPayment(pool,input){
 if(!verifySandboxWebhook(input))return {action:'rejected'};
 let event;
 try{event=JSON.parse(input.body.toString('utf8'));}catch{return {action:'rejected'};}
 if(!event||event.type!=='sandbox.payment.succeeded'||!uuid(event.invoiceId)||!uuid(event.reservationKey)||!Number.isSafeInteger(event.amountCents)||event.amountCents<=0||event.currency!=='USD')return {action:'rejected'};
 let db;
 try{
  db=await pool.connect();
  await db.query('BEGIN');
  const receipt=await receiveSandboxWebhook(db,input);
  if(receipt.action==='duplicate'){await db.query('COMMIT');return {action:'duplicate'};}
  if(receipt.action!=='recorded')throw Error('receipt rejected');
  const attempt=await db.query(`SELECT a.invoice_id FROM commercial.checkout_attempts a JOIN commercial.invoices i ON i.id=a.invoice_id
 WHERE a.invoice_id=$1 AND a.idempotency_key=$2 AND a.status='created' AND i.status='pending' AND i.amount_cents=$3 AND i.currency=$4 FOR UPDATE OF a,i`,[event.invoiceId,event.reservationKey,event.amountCents,event.currency]);
  if(attempt.rowCount!==1)throw Error('reservation mismatch');
  const payment=await db.query("INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES($1,'sandbox',$2,$3,$4) RETURNING id",[event.invoiceId,event.eventId,event.amountCents,event.currency]);
  await db.query('SELECT commercial.activate_test_payment($1)',[payment.rows[0].id]);
  await db.query("UPDATE commercial.checkout_attempts SET status='paid' WHERE invoice_id=$1",[event.invoiceId]);
  await db.query('COMMIT');
  return {action:'activated_sandbox'};
 }catch{
  if(db)try{await db.query('ROLLBACK');}catch{db.release(true);db=null;}
  return {action:'reconcile'};
 }finally{if(db)db.release();}
}
