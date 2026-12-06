import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkUsdtAmount} from './ton-usdt-amount.mjs';
const h='ab'.repeat(32),m='cd'.repeat(32),w='0:'+'ef'.repeat(32),amount='9007199254740993';
const t={hash:h,account:{address:w},success:true,aborted:false,in_msg:{hash:m,destination:{address:w},bounced:false,op_code:'0x178d4519',decoded_body:{amount}}};
test('exact integer amount and recipient message',async()=>{
 const check=(v,a=amount)=>checkUsdtAmount(h,w,m,a,{fetcher:async()=>new Response(JSON.stringify(v))});
 assert.equal(await check(t),true);
 assert.equal(await check(t,'9007199254740992'),false);
 for(const patch of [{bounced:true},{hash:h},{op_code:'0x0f8a7ea5'},{decoded_body:{amount:Number(amount)}}])assert.equal(await check({...t,in_msg:{...t.in_msg,...patch}}),false);
 assert.equal(await check({...t,aborted:true}),false);
});
