import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverExpiredStripeLinkEvidence,scanExpiredStripeLinkEvidence} from './stripe-link-discovery.mjs';
const invoiceId='11111111-1111-4111-8111-111111111111',userId='22222222-2222-4222-8222-222222222222',key='33333333-3333-4333-8333-333333333333';
const row={invoice_id:invoiceId,user_id:userId,reservation_key:key,plan_id:'pro',amount_cents:2900,currency:'usd',payment_link_id:'plink_fixture',session_id:null,created_at:100,expires_at:200};
const metadata={invoice_id:invoiceId,reservation_key:key,plan_id:'pro'};
const s={object:'checkout.session',id:'cs_test_fixture',livemode:false,metadata,payment_link:'plink_fixture',client_reference_id:key,mode:'subscription',currency:'usd',amount_total:2900,created:110,invoice:'in_fixture',subscription:'sub_fixture',status:'complete',payment_status:'paid'};
const list={object:'list',has_more:false,data:[s]};
function fixture({listing=list,stored=null,refund=0}={}){
 const queries=[],calls=[];
 const db={query:async(sql,args)=>{
  queries.push({sql,args});
  if(sql.includes('list_expired'))return {rows:[{invoice_id:invoiceId}]};
  if(sql.includes('read_expired'))return {rows:[{...row,session_id:stored}]};
  assert.match(sql,/recover_verified_stripe_test_link_receipt/);
  assert.deepEqual(args,[invoiceId,userId,key,'plink_fixture','cs_test_fixture','in_fixture','inpay_fixture','pi_fixture','ch_fixture','sub_fixture',120,2900,'usd']);
  return {rows:[{action:'recorded'}]};
 }};
 const fetcher=async(url,options)=>{
  const u=new URL(url);calls.push(u.pathname);
  assert.equal(u.origin,'https://api.stripe.com');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  let data;
  if(u.pathname==='/v1/checkout/sessions'){
   assert.equal(u.searchParams.get('payment_link'),'plink_fixture');assert.equal(u.searchParams.get('status'),'complete');assert.equal(u.searchParams.get('limit'),'2');data=listing;
  }else if(u.pathname==='/v1/payment_links/plink_fixture')data={object:'payment_link',id:'plink_fixture',livemode:false,metadata,restrictions:{completed_sessions:{limit:1,count:1}}};
  else if(u.pathname==='/v1/checkout/sessions/cs_test_fixture')data=s;
  else if(u.pathname==='/v1/invoice_payments')data={object:'list',has_more:false,data:[{object:'invoice_payment',livemode:false,id:'inpay_fixture',status:'paid',invoice:'in_fixture',currency:'usd',amount_paid:2900,payment:{type:'payment_intent',payment_intent:'pi_fixture'},status_transitions:{paid_at:120}}]};
  else if(u.pathname==='/v1/payment_intents/pi_fixture')data={object:'payment_intent',id:'pi_fixture',livemode:false,status:'succeeded',currency:'usd',amount:2900,amount_received:2900,latest_charge:'ch_fixture'};
  else if(u.pathname==='/v1/charges/ch_fixture')data={object:'charge',id:'ch_fixture',livemode:false,payment_intent:'pi_fixture',currency:'usd',status:'succeeded',paid:true,captured:true,amount:2900,amount_captured:2900,amount_refunded:refund,refunded:false,disputed:false};
  else throw Error('Unexpected request');
  return {ok:true,json:async()=>data};
 };
 const input={db,enabled:true,secretKey:'sk_test_fixture',invoiceId,fetcher};
 return {input,queries,calls,run:()=>discoverExpiredStripeLinkEvidence(input)};
}
test('discovers missing session and re-verifies all five objects before recording',async()=>{
 const f=fixture();assert.equal((await f.run()).action,'recorded');assert.equal(f.calls.length,6);assert.equal(f.queries.length,3);
});
test('stored session skips listing but still independently verifies',async()=>{
 const f=fixture({stored:s.id});assert.equal((await f.run()).action,'recorded');assert.equal(f.calls.length,5);
});
for(const [name,listing,expected] of [
 ['empty',{...list,data:[]},'not_found'],['ambiguous',{...list,data:[s,s]},'reconcile'],['truncated',{...list,has_more:true},'reconcile'],
 ['live',{...list,data:[{...s,livemode:true}]},'mismatch'],['foreign',{...list,data:[{...s,client_reference_id:'foreign'}]},'mismatch']
])test(name,async()=>{const f=fixture({listing});assert.equal((await f.run()).action,expected);assert.equal(f.queries.length,1);});
test('refunded candidate never records',async()=>{const f=fixture({refund:1});assert.equal((await f.run()).action,'blocked');assert.equal(f.queries.length,2);});
test('disabled and live credentials never access database or provider',async()=>{
 const f=fixture();for(const input of [{enabled:false},{secretKey:'sk_live_fixture'}])assert.equal((await discoverExpiredStripeLinkEvidence({...f.input,...input})).action,'disabled');assert.equal(f.queries.length,0);assert.equal(f.calls.length,0);
});
test('bounded scan advances cursor even when no paid session is found',async()=>{
 const f=fixture({listing:{...list,data:[]}});const r=await scanExpiredStripeLinkEvidence({...f.input,limit:1});assert.deepEqual(r,{action:'scanned',results:[{invoiceId,action:'not_found'}],nextCursor:invoiceId});assert.deepEqual(f.queries[0].args,[null,1]);
});
