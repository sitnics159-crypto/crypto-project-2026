import {verifyStripeTestWebhook} from './stripe-test-checkout.mjs';

// Only a signed, independently retrieved, succeeded full test renewal refund
// may reach the restricted database function. No live keys or public route.
export async function applyStripeTestRefund({db,enabled=false,secretKey,fetcher=fetch,...webhook}={}){
 if(enabled!==true)return {action:'disabled'};
 if(typeof secretKey!=='string'||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey))throw new Error('Stripe test refund disabled');
 const event=verifyStripeTestWebhook(webhook);
 const r=event.data?.object;
 const valid=x=>x?.object==='refund'&&/^re_[A-Za-z0-9]+$/.test(x.id??'')&&/^pi_[A-Za-z0-9]+$/.test(x.payment_intent??'')&&/^ch_[A-Za-z0-9]+$/.test(x.charge??'')&&x.status==='succeeded'&&x.currency==='usd'&&Number.isSafeInteger(x.amount)&&x.amount>0;
 if(!['refund.created','refund.updated'].includes(event.type)||!valid(r))return {action:'unmatched'};
 const get=async path=>{
  const response=await fetcher('https://api.stripe.com/v1/'+path,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('Stripe refund evidence unavailable');
  return response.json();
 };
 const confirmed=await get('refunds/'+r.id);
 if(!valid(confirmed)||['id','payment_intent','charge','amount','currency'].some(k=>confirmed[k]!==r[k]))return {action:'unmatched'};
 const charge=await get('charges/'+r.charge);
 if(charge?.object!=='charge'||charge.id!==r.charge||charge.livemode!==false||charge.payment_intent!==r.payment_intent||charge.currency!==r.currency||charge.paid!==true||charge.refunded!==true||charge.amount!==r.amount||charge.amount_refunded!==r.amount)return {action:'reconcile'};
 const result=await db.query('SELECT commercial.apply_stripe_test_refund($1,$2,$3,$4,$5) AS action',[r.id,r.payment_intent,event.id,r.amount,r.currency]);
 const action=result.rows[0]?.action;
 if(result.rowCount!==1||!['refunded_test','duplicate','reconcile'].includes(action))throw new Error('Refund accounting not confirmed');
 return {action};
}
