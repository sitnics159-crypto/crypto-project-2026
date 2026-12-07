import {confirmStripeTestInvoicePayment} from './stripe-test-checkout.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&/^[A-Za-z0-9_]+$/.test(v)&&v.length<=200;

// Read-only candidate inspection. All order fields and expectedLink must come
// from trusted server storage, never the return URL or customer input.
// Requires a pre-bound session; a public reference alone is not ownership proof.
export async function inspectPaymentLinkOrder({order,expectedLink,sessionId,secretKey,fetcher=fetch}={}){
 if(!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))throw Error('Sandbox verification disabled');
 if(!uuid(order?.invoiceId)||!uuid(order?.userId)||!uuid(order?.reservationKey)||
    order.planId!=='pro'||order.amountCents!==2900||order.currency!=='usd'||
    !id(expectedLink,'plink_')||!id(sessionId,'cs_test_')||
    order.sessionId!==sessionId||order.paymentLinkId!==expectedLink)return {action:'blocked'};
 let session;
 try{
  const response=await fetcher('https://api.stripe.com/v1/checkout/sessions/'+sessionId,{
   method:'GET',redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return {action:'unavailable'};
  session=await response.json();
 }catch{return {action:'unavailable'};}
 if(session?.object!=='checkout.session'||session.id!==sessionId||session.livemode!==false||
    session.payment_link!==expectedLink||session.mode!=='subscription'||
    session.client_reference_id!==order.reservationKey||session.amount_total!==2900||
    session.currency!=='usd')return {action:'mismatch'};
 if(session.status!=='complete'||session.payment_status!=='paid')return {action:'blocked'};
 if(!id(session.invoice,'in_')||!id(session.subscription,'sub_'))return {action:'mismatch'};
 try{
  const payment=await confirmStripeTestInvoicePayment({secretKey,fetcher,invoiceId:session.invoice,amount:2900,currency:'usd'});
  if(!payment)return {action:'blocked'};
  return {action:'paid_candidate',invoiceId:order.invoiceId,userId:order.userId,sessionId,
   stripeInvoiceId:session.invoice,stripeSubscriptionId:session.subscription,...payment};
 }catch{return {action:'unavailable'};}
}
