import {confirmStripeTestInvoicePayment} from './stripe-test-checkout.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// Read-only reconciliation. Never create another session or grant access from
// incomplete provider evidence. A separate atomic recovery step consumes evidence.
export async function inspectExpiredStripeTestOrder({order,secretKey,fetcher=fetch,now=Math.floor(Date.now()/1000)}={}){
 if(!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))throw Error('Sandbox reconciliation disabled');
 if(!uuid(order?.invoiceId)||!uuid(order?.reservationKey)||order.planId!=='pro'||order.amountCents!==2900||order.currency!=='usd'||!Number.isSafeInteger(order.sessionExpiresAt)||!Number.isSafeInteger(now)||order.sessionExpiresAt>now)return {action:'blocked'};
 if(!/^cs_test_[A-Za-z0-9]+$/.test(order.sessionId??''))return {action:'unknown_session'};
 let session;
 try{
  const response=await fetcher('https://api.stripe.com/v1/checkout/sessions/'+order.sessionId,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return {action:'unavailable'};
  session=await response.json();
 }catch{return {action:'unavailable'};}
 if(session?.object!=='checkout.session'||session.livemode!==false||session.id!==order.sessionId||session.mode!=='subscription'||session.expires_at!==order.sessionExpiresAt||session.client_reference_id!==order.invoiceId||session.metadata?.invoice_id!==order.invoiceId||session.metadata?.reservation_key!==order.reservationKey||session.metadata?.plan_id!==order.planId||session.amount_total!==2900||session.currency!=='usd')return {action:'mismatch'};
 if(session.status==='expired'&&session.payment_status==='unpaid'&&session.invoice==null&&session.subscription==null&&session.payment_intent==null)return {action:'expired_unpaid_candidate'};
 if(session.status!=='complete'||session.payment_status!=='paid'||!/^in_[A-Za-z0-9]+$/.test(session.invoice??'')||!/^sub_[A-Za-z0-9]+$/.test(session.subscription??''))return {action:'blocked'};
 try{
  const payment=await confirmStripeTestInvoicePayment({secretKey,fetcher,invoiceId:session.invoice,amount:2900,currency:'usd'});
  if(!payment)return {action:'blocked'};
  return {action:'paid_recovery_candidate',invoiceId:order.invoiceId,sessionId:session.id,stripeInvoiceId:session.invoice,stripeSubscriptionId:session.subscription,...payment};
 }catch{return {action:'unavailable'};}
}
