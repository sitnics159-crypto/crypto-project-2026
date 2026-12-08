// Read-only, Sandbox-only evidence for a future restricted activation worker.
// A caller must load the reservation from trusted storage, not the browser.
// A positive result is not an authorization to grant access by itself.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const ident=(v,p)=>typeof v==='string'&&v.length<=255&&v.startsWith(p)&&/^[A-Za-z0-9_]+$/.test(v)&&v.length>p.length;
export async function verifySandboxLinkPayment({order,sessionId,secretKey,fetcher=fetch,recoverExpired=false,now=Math.floor(Date.now()/1000)}={}){
 if(!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))throw Error('Sandbox verification disabled');
 if(!uuid(order?.invoiceId)||!uuid(order?.userId)||!uuid(order?.reservationKey)||
    order.planId!=='pro'||order.amountCents!==2900||order.currency!=='usd'||
    !ident(order.paymentLinkId,'plink_')||!ident(sessionId,'cs_test_')||
    (order.sessionId!=null&&order.sessionId!==sessionId)||
    !Number.isSafeInteger(order.createdAt)||!Number.isSafeInteger(order.expiresAt)||
    !Number.isSafeInteger(now)||order.createdAt>=order.expiresAt||(recoverExpired===true?now<order.expiresAt:now>=order.expiresAt)||now<order.createdAt)
  return {action:'blocked'};
 const get=async path=>{
  const response=await fetcher('https://api.stripe.com/v1/'+path,{method:'GET',redirect:'error',
   headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Provider unavailable');
  return response.json();
 };
 const metadata=m=>m?.invoice_id===order.invoiceId&&m?.reservation_key===order.reservationKey&&m?.plan_id==='pro';
 try{
  const link=await get('payment_links/'+order.paymentLinkId);
  if(link?.object!=='payment_link'||link.id!==order.paymentLinkId||link.livemode!==false||
     !metadata(link.metadata)||link.restrictions?.completed_sessions?.limit!==1||
     link.restrictions.completed_sessions.count!==1)return {action:'mismatch'};
  const s=await get('checkout/sessions/'+sessionId);
  if(s?.object!=='checkout.session'||s.id!==sessionId||s.livemode!==false||
     s.payment_link!==order.paymentLinkId||s.client_reference_id!==order.reservationKey||
     !metadata(s.metadata)||s.mode!=='subscription'||s.currency!=='usd'||s.amount_total!==2900||
     !Number.isSafeInteger(s.created)||s.created<order.createdAt||s.created>=order.expiresAt||
     !ident(s.invoice,'in_')||!ident(s.subscription,'sub_'))return {action:'mismatch'};
  if(s.status!=='complete'||s.payment_status!=='paid')return {action:'blocked'};
  const list=await get('invoice_payments?'+new URLSearchParams({invoice:s.invoice,status:'paid',limit:'2'}));
  if(list?.object!=='list'||list.has_more!==false||!Array.isArray(list.data)||list.data.length!==1)return {action:'blocked'};
  const p=list.data[0],paidAt=p?.status_transitions?.paid_at,piId=p?.payment?.payment_intent;
  if(p?.object!=='invoice_payment'||p.livemode!==false||p.status!=='paid'||p.invoice!==s.invoice||
     p.currency!=='usd'||p.amount_paid!==2900||!ident(p.id,'inpay_')||p.payment?.type!=='payment_intent'||
     !ident(piId,'pi_')||!Number.isSafeInteger(paidAt)||paidAt<s.created||paidAt>=order.expiresAt||paidAt>now)
   return {action:'blocked'};
  const pi=await get('payment_intents/'+piId);
  if(pi?.object!=='payment_intent'||pi.id!==piId||pi.livemode!==false||pi.status!=='succeeded'||
     pi.currency!=='usd'||pi.amount!==2900||pi.amount_received!==2900||!ident(pi.latest_charge,'ch_'))return {action:'blocked'};
  const ch=await get('charges/'+pi.latest_charge);
  if(ch?.object!=='charge'||ch.id!==pi.latest_charge||ch.livemode!==false||ch.payment_intent!==piId||
     ch.currency!=='usd'||ch.status!=='succeeded'||ch.paid!==true||ch.captured!==true||
     ch.amount!==2900||ch.amount_captured!==2900||ch.amount_refunded!==0||ch.refunded!==false||ch.disputed!==false)
   return {action:'blocked'};
  return {action:'verified_candidate',invoiceId:order.invoiceId,userId:order.userId,reservationKey:order.reservationKey,
   paymentLinkId:order.paymentLinkId,sessionId,stripeInvoiceId:s.invoice,stripeSubscriptionId:s.subscription,
   stripeInvoicePaymentId:p.id,externalPaymentId:piId,chargeId:ch.id,paidAt,amountCents:2900,currency:'usd'};
 }catch{return {action:'unavailable'};}
}
