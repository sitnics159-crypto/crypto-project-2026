import {verifyStripeTestWebhook} from './stripe-test-checkout.mjs';

const id=(v,prefix)=>typeof v==='string'&&new RegExp('^'+prefix+'[A-Za-z0-9]+$').test(v);
const events=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded']);
export function matchStandaloneTestEvent(event,expected){
 const s=event?.data?.object;
 return event?.livemode===false&&events.has(event.type)&&id(event.id,'evt_')&&
  id(expected?.sessionId,'cs_test_')&&id(expected?.paymentIntentId,'pi_')&&
  s?.object==='checkout.session'&&s.livemode===false&&s.mode==='payment'&&
  s.status==='complete'&&s.payment_status==='paid'&&s.currency==='usd'&&s.amount_total===4900&&
  s.id===expected.sessionId&&s.payment_intent===expected.paymentIntentId&&
  s.metadata?.project==='crypto-project-2026'&&s.metadata?.environment==='sandbox'&&
  s.metadata?.purpose==='standalone_test_order_49_usd'&&s.metadata?.ledger==='excluded';
}

// Exactly one isolated test receipt per session/payment. No order activation,
// subscriptions, revenue or accounting entries. Conflicting evidence fails closed.
export async function registerStandaloneTestEvent(db,event,expected){
 if(!matchStandaloneTestEvent(event,expected))return 'ignored';
 const s=event.data.object;
 const row=await db.query(
  'INSERT INTO sandbox_evidence.stripe_one_time_receipts(event_id, session_id, payment_intent_id, amount_cents, currency) VALUES ($1,$2,$3,4900,\'usd\') ON CONFLICT DO NOTHING RETURNING session_id',
  [event.id,s.id,s.payment_intent]);
 if(row.rowCount===1)return 'recorded';
 const existing=await db.query('SELECT session_id,payment_intent_id,amount_cents,currency FROM sandbox_evidence.stripe_one_time_receipts WHERE session_id=$1 OR payment_intent_id=$2 OR event_id=$3',[s.id,s.payment_intent,event.id]);
 if(existing.rowCount===1&&existing.rows[0].session_id===s.id&&existing.rows[0].payment_intent_id===s.payment_intent&&existing.rows[0].amount_cents===4900&&existing.rows[0].currency==='usd')return 'duplicate';
 throw Error('Conflicting sandbox receipt');
}
export function createStandaloneTestReceiver({db,secret,expected}){
 if(!/^whsec_[A-Za-z0-9]+$/.test(secret??'')||!id(expected?.sessionId,'cs_test_')||!id(expected?.paymentIntentId,'pi_')||typeof db?.query!=='function')throw Error('Invalid standalone sandbox configuration');
 return async(req,res)=>{
  const send=(code,action)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({action}));};
  if(req.method!=='POST')return send(405,'method_not_allowed');
  const chunks=[];let size=0,event;
  try{
   for await(const chunk of req){
    size+=chunk.length;
    if(size>262144)return send(413,'invalid_body');
    chunks.push(Buffer.from(chunk));
   }
   event=verifyStripeTestWebhook({body:Buffer.concat(chunks),signature:req.headers['stripe-signature'],secret});
  }catch{return send(400,'invalid_signature');}
  try{return send(200,await registerStandaloneTestEvent(db,event,expected));}
  catch{return send(503,'receipt_not_recorded');}
 };
}
