import { applyStripeTestRefund } from '../commercial/stripe-test-refund.mjs';
import { verifyStripeTestWebhook } from '../commercial/stripe-test-checkout.mjs';

export const stripeRefundPath = '/api/stripe/test/refund-webhook';
export function createStripeRefundReceiver({db,secret,secretKey,fetcher,enabled=false}={}){
 if(!enabled) return undefined;
 if(enabled!==true||!/^whsec_[A-Za-z0-9]+$/.test(secret??'')||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??'')||typeof db?.query!=='function')throw new Error('Invalid sandbox configuration');
 let active=0;
 return async (req,res)=>{
  const send=(status,body)=>res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}).end(JSON.stringify(body));
  if(req.url!==stripeRefundPath)return send(404,{error:'not_found'});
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
   if(!['refund.created','refund.updated'].includes(event.type))return send(200,{action:'ignored'});
   const result=await applyStripeTestRefund({db,secret,secretKey,fetcher,enabled:true,body,signature});
   // A valid but unsupported refund must remain visible for reconciliation.
   if(!['refunded_test','duplicate'].includes(result.action))return send(503,{action:'reconcile'});
   return send(200,result);
  }catch{if(!res.headersSent&&!res.destroyed)return send(503,{error:'unavailable'});}
  finally{active--;}
 };
}
