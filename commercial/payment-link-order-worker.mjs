const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// Isolated adapter: reserve and persist must be trusted server-side operations.
// A separate SQL migration must implement the durable link mapping before wiring.
export function createSandboxPaymentLinkWorker({enabled=false,secretKey,priceId,reserve,persist,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??'')||
    !/^price_[A-Za-z0-9]+$/.test(priceId??'')||typeof reserve!=='function'||typeof persist!=='function')throw Error('Invalid Sandbox link configuration');
 return async function start({subject,planId}={}){
  if(!uuid(subject)||planId!=='pro')throw Error('Invalid verified account');
  const order=await reserve(subject);
  if(!uuid(order?.invoiceId)||!uuid(order?.userId)||!uuid(order?.reservationKey)||
     order.planId!=='pro'||order.amountCents!==2900||order.currency!=='usd'||
     !Number.isSafeInteger(order.expiresAt)||order.expiresAt<=Math.floor(Date.now()/1000))throw Error('Invalid Sandbox reservation');
  const form=new URLSearchParams({
   'line_items[0][price]':priceId,'line_items[0][quantity]':'1',
   'automatic_tax[enabled]':'false','payment_method_types[0]':'card',
   'restrictions[completed_sessions][limit]':'1',
   'metadata[invoice_id]':order.invoiceId,'metadata[reservation_key]':order.reservationKey,
   'metadata[plan_id]':'pro','after_completion[type]':'hosted_confirmation',
   'after_completion[hosted_confirmation][custom_message]':'Sandbox only. Access is not automatically activated.'
  });
  const response=await fetcher('https://api.stripe.com/v1/payment_links',{
   method:'POST',redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive','Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'payment-link-'+order.reservationKey},body:form,signal:AbortSignal.timeout(10000)});
  if(!response?.ok)throw Error('Sandbox link unavailable');
  const link=await response.json();
  if(link?.object!=='payment_link'||link.livemode!==false||link.active!==true||
     !/^plink_[A-Za-z0-9]+$/.test(link.id??'')||link.currency!=='usd'||
     link.metadata?.invoice_id!==order.invoiceId||link.metadata?.reservation_key!==order.reservationKey||
     link.metadata?.plan_id!=='pro'||link.restrictions?.completed_sessions?.limit!==1||
     link.restrictions?.completed_sessions?.count!==0)throw Error('Invalid Sandbox link');
  const url=new URL(link.url);
  if(url.origin!=='https://buy.stripe.com'||url.username||url.password||
     !/^\/test_[A-Za-z0-9]+$/.test(url.pathname)||url.search||url.hash)throw Error('Invalid Sandbox link URL');
  const saved=await persist({userId:order.userId,invoiceId:order.invoiceId,reservationKey:order.reservationKey,paymentLinkId:link.id});
  if(saved!==link.id)throw Error('Sandbox link not persisted');
  url.searchParams.set('client_reference_id',order.reservationKey);
  return {invoiceId:order.invoiceId,paymentLinkId:link.id,url:url.href,livemode:false};
 };
}
