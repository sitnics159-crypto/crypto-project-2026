import {verifySandboxLinkPayment} from './stripe-link-confirmation.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// A distinct restricted adapter is mandatory. No public endpoint or live key.
export async function activateRecoveredStripeLink({db,enabled=false,secretKey,invoiceId,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if(!uuid(invoiceId))return {action:'blocked'};
 try{
  const {rows}=await db.query('SELECT * FROM commercial.read_stripe_test_activation_order($1)',[invoiceId]);
  if(rows.length!==1||rows[0].invoice_id!==invoiceId)return {action:'blocked'};
  const r=rows[0],now=Math.floor(Date.now()/1000);
  const order={invoiceId:r.invoice_id,userId:r.user_id,reservationKey:r.reservation_key,planId:r.plan_id,amountCents:r.amount_cents,currency:r.currency,paymentLinkId:r.payment_link_id,sessionId:r.session_id,createdAt:Number(r.created_at),expiresAt:Number(r.expires_at)};
  const e=await verifySandboxLinkPayment({order,sessionId:r.session_id,secretKey,fetcher,now,recoverExpired:now>=order.expiresAt});
  if(e.action!=='verified_candidate')return {action:e.action};
  const result=await db.query('SELECT commercial.activate_reverified_stripe_test_link($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS sid',[e.invoiceId,e.userId,e.reservationKey,e.paymentLinkId,e.sessionId,e.stripeInvoiceId,e.stripeInvoicePaymentId,e.externalPaymentId,e.chargeId,e.stripeSubscriptionId,e.paidAt,e.amountCents,e.currency]);
  if(result.rows.length!==1||!uuid(result.rows[0].sid))return {action:'reconcile'};
  return {action:'activated',invoiceId,subscriptionId:result.rows[0].sid};
 }catch{return {action:'reconcile'};}
}
export async function runStripeActivationBatch({db,enabled=false,secretKey,after=null,limit=5,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if((after!==null&&!uuid(after))||!Number.isInteger(limit)||limit<1||limit>10)return {action:'blocked'};
 try{
  const {rows}=await db.query('SELECT * FROM commercial.list_stripe_test_activation_candidates($1,$2)',[after,limit]);
  if(rows.length>limit||rows.some(r=>!uuid(r.invoice_id))||rows.some((r,i)=>r.invoice_id<=(i?rows[i-1].invoice_id:after??'')))return {action:'reconcile'};
  const results=[];
  for(const r of rows)results.push({invoiceId:r.invoice_id,...await activateRecoveredStripeLink({db,enabled:true,secretKey,invoiceId:r.invoice_id,fetcher})});
  return {action:'processed',results,nextCursor:rows.length===limit?rows.at(-1).invoice_id:null};
 }catch{return {action:'reconcile'};}
}
