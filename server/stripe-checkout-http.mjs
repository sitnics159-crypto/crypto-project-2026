import {activateReservedStripeTestWebhook,verifyStripeTestWebhook} from '../commercial/stripe-test-checkout.mjs';
export const stripeCheckoutPath='/api/stripe/test/checkout-webhook';

export function createStripeCheckoutReceiver({db,secret,secretKey,fetcher,enabled=false}={}){
 if(enabled!==true)return undefined;
 if(!/^whsec_[A-Za-z0-9]+$/.test(secret??'')||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??'')||typeof db?.query!=='function')throw Error('Invalid test checkout configuration');
 let active=0;
 return async(req,res)=>{
  const send=(status,body)=>res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}).end(JSON.stringify(body));
  if(req.url!==stripeCheckoutPath)return send(404,{error:'not_found'});
  if(req.method!=='POST')return send(405,{error:'method_not_allowed'});
  if(req.headers['content-type']?.split(';',1)[0]!=='application/json')return send(415,{error:'unsupported_media_type'});
  const signatures=req.headersDistinct?.['stripe-signature'];
  if(signatures?.length!==1)return send(400,{error:'invalid_signature'});
  if(active>=4)return send(503,{error:'busy'});
  active++;
  try{
   const chunks=[];let size=0;
   for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>262144){res.setHeader('connection','close');return send(413,{error:'too_large'});}
    chunks.push(chunk);
   }
   const body=Buffer.concat(chunks),signature=signatures[0];
   let event;
   try{event=verifyStripeTestWebhook({body,signature,secret});}catch{return send(400,{error:'invalid_signature'});}
   if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))return send(200,{action:'ignored'});
   const session=event.data?.object;
   if(session?.livemode!==false||session.mode!=='subscription'||session.metadata?.plan_id!=='pro'||session.amount_total!==2900||session.currency!=='usd')return send(503,{action:'reconcile'});
   if(session.payment_status!=='paid')return send(200,{action:'awaiting_payment'});
   const result=await activateReservedStripeTestWebhook({db,enabled:true,secret,secretKey,fetcher,body,signature});
   if(result.action!=='activated_test')return send(503,{action:'reconcile'});
   return send(200,{action:'activated_test'});
  }catch{if(!res.headersSent&&!res.destroyed)return send(503,{error:'unavailable'});}
  finally{active--;}
 };
}
