import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {applyStripeTestRefund} from './stripe-test-refund.mjs';
const now=1796644091,secret='whsec_fixture',secretKey='sk_test_fixture';
const refund={object:'refund',id:'re_fixture',payment_intent:'pi_fixture',charge:'ch_fixture',status:'succeeded',currency:'usd',amount:2900};
const charge={object:'charge',id:'ch_fixture',payment_intent:'pi_fixture',livemode:false,currency:'usd',paid:true,refunded:true,amount:2900,amount_refunded:2900};
function fixture({eventPatch={},refundPatch={},providerPatch={},chargePatch={},action='refunded_test'}={}){
 const body=Buffer.from(JSON.stringify({id:'evt_fixture',livemode:false,type:'refund.updated',data:{object:{...refund,...refundPatch}},...eventPatch}));
 const signature='t='+now+',v1='+createHmac('sha256',secret).update(now+'.').update(body).digest('hex');
 const calls=[];
 return {calls,options:{enabled:true,secretKey,secret,now,body,signature,fetcher:async url=>({ok:true,json:async()=>url.includes('/refunds/')?{...refund,...providerPatch}:{...charge,...chargePatch}}),db:{query:async(sql,args)=>{calls.push(args);return {rowCount:1,rows:[{action}]};}}}};
}
test('verified full refund invokes atomic accounting once per delivery',async()=>{
 const f=fixture();assert.deepEqual(await applyStripeTestRefund(f.options),{action:'refunded_test'});assert.deepEqual(f.calls,[['re_fixture','pi_fixture','evt_fixture',2900,'usd']]);
 const retry=fixture({action:'duplicate'});assert.deepEqual(await applyStripeTestRefund(retry.options),{action:'duplicate'});
});
test('rejects forged signature and live mode before accounting',async()=>{
 for(const f of [fixture(),fixture({eventPatch:{livemode:true}})]){if(f===undefined)continue; if(JSON.parse(f.options.body).livemode===false)f.options.signature='invalid';await assert.rejects(applyStripeTestRefund(f.options));assert.equal(f.calls.length,0);}
});
test('rejects inconsistent or partial refund and disabled mode',async()=>{
 for(const f of [fixture({providerPatch:{amount:1}}),fixture({chargePatch:{amount_refunded:1}}),fixture({refundPatch:{status:'pending'}}),fixture({chargePatch:{livemode:true}})]){assert.ok(['unmatched','reconcile'].includes((await applyStripeTestRefund(f.options)).action));assert.equal(f.calls.length,0);}
 const f=fixture();assert.deepEqual(await applyStripeTestRefund({...f.options,enabled:false}),{action:'disabled'});assert.equal(f.calls.length,0);
});
