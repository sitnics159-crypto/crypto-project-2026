import {routePayment} from './payment-routing.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Trusted server inputs only. db.query must resolve after autocommit.
// Sandbox reservation only; never invokes a payment provider.
export async function reserveCheckout(db,{userId,invoiceId,provider,method='card',country}={}){
 if(!uuid(userId)||!uuid(invoiceId)) return {action:'denied'};
 try {
  routePayment({invoiceId,provider,method,country});
  const r=await db.query(`INSERT INTO commercial.checkout_attempts(invoice_id,provider,method)
 SELECT id,$3,$4 FROM commercial.invoices
 WHERE id=$1 AND user_id=$2 AND status='pending' AND expires_at>clock_timestamp() AND amount_cents>0
 ON CONFLICT(invoice_id) DO NOTHING RETURNING invoice_id,idempotency_key,provider,method`,[invoiceId,userId,provider,method]);
  if(r.rowCount===1&&uuid(r.rows[0]?.idempotency_key)) return {action:'reserved_sandbox',...r.rows[0]};
  return {action:'reconcile_or_denied'};
 }catch{return {action:'reconcile_or_denied'};}
}
