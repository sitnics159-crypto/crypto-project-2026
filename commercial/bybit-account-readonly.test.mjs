import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readBybitAccount,renderBybitAccountReadonly} from '../server/bybit-account-readonly.mjs';
const address='1BoatSLRHtKNngkdXEeobR76b53LETtpyT', apiKey='fixture-key', apiSecret='fixture-secret', now=()=>1760000000000;
const options={googleEnabled:true,financeOwnerEmail:'owner@example.test',user:{email:'owner@example.test',emailVerified:true},address};
const config={enabled:true,apiKey,apiSecret,address,now};
const txid='a'.repeat(64);
const row={coin:'BTC',chain:'BTC',toAddress:address,txID:txid,status:3,depositType:'0',travelRuleStatus:0,id:'123',txIndex:'0',successAt:'1759999999000',confirmations:'3',depositFee:'0',amount:'0.00000001'};
function fixture(overrides={}){
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push(url.pathname);
  assert.equal(url.origin,'https://api.bybit.com');
  assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
  assert.equal(init.headers['X-BAPI-SIGN'],createHmac('sha256',apiSecret).update(String(now())+apiKey+'5000'+url.searchParams.toString()).digest('hex'));
  let result;
  switch(url.pathname){
   case '/v5/user/query-api':result={readOnly:1,apiKey,isMaster:true,...overrides.key};break;
   case '/v5/asset/deposit/query-address':result={coin:'BTC',chains:[{chain:'BTC',addressDeposit:address}],...overrides.address};break;
   case '/v5/asset/transfer/query-account-coins-balance':{
    const accountType=url.searchParams.get('accountType');
    if(overrides.fail===accountType)return new Response('error',{status:403});
    result={accountType,balance:[{coin:'BTC',walletBalance:accountType==='FUND'?'0.00000001':'0'}]};break;
   }
   case '/v5/asset/deposit/query-record':result={rows:[row],nextPageCursor:'',...overrides.deposits};break;
   default: assert.fail('Unexpected endpoint');
  }
  return Response.json({retCode:0,result});
 };
 return {fetcher,calls};
}
test('signed GETs, separate account balances and verified deposit',async()=>{
 const {calls,fetcher}=fixture();
 const result=await readBybitAccount({...config,fetcher});
 assert.equal(calls.length,5);assert.equal(result.fund,'0.00000001');assert.equal(result.unified,'0');
 assert.equal(result.deposits.candidates[0].amountAtomic,'1');
});
test('read-write and non-master keys rejected before account reads',async()=>{
 for(const key of [{readOnly:0},{readOnly:'1'},{isMaster:false},{apiKey:'other'}]){
  const {calls,fetcher}=fixture({key});await assert.rejects(readBybitAccount({...config,fetcher}));assert.equal(calls.length,1);
 }
});
test('changed deposit address rejects all balance/history requests',async()=>{
 const {calls,fetcher}=fixture({address:{chains:[{chain:'BTC',addressDeposit:'other'}]}});
 await assert.rejects(readBybitAccount({...config,fetcher}));assert.equal(calls.length,2);
});
test('unauthorized and disabled configurations make no request',async()=>{
 const noFetch=()=>assert.fail('unexpected fetch');
 for(const extra of [{user:null},{user:{...options.user,banned:true}},{user:{...options.user,emailVerified:false}},{user:{...options.user,email:'other@example.test'}},{googleEnabled:false}]){
  assert.equal(await renderBybitAccountReadonly('<main></main>',{...options,...extra},{...config,fetcher:noFetch}),'<main></main>');
 }
 assert.match(await renderBybitAccountReadonly('<main></main>',options,{...config,enabled:false,fetcher:noFetch}),/не подключён/);
});
test('partial balance failure is not zero; only qualifying target deposits shown',async()=>{
 const {fetcher}=fixture({fail:'FUND',deposits:{rows:[row,{...row,id:'124',status:1},{...row,id:'125',chain:'OTHER'},{...row,id:'126',travelRuleStatus:2}],nextPageCursor:'next'}});
 const html=await renderBybitAccountReadonly('<main></main>',options,{...config,fetcher});
 assert.match(html,/FUND — баланс BTC: недоступен/);assert.match(html,/UNIFIED — баланс BTC: 0 BTC/);
 assert.match(html,/0\.00000001 BTC/);assert.match(html,/условия сверки: 2/);
 assert.match(html,/следующие страницы/);assert.doesNotMatch(html,/fixture-key|fixture-secret/);
});
test('duplicate evidence withheld',async()=>{
 const {fetcher}=fixture({deposits:{rows:[row,{...row}]}});
 const result=await readBybitAccount({...config,fetcher});assert.equal(result.deposits,null);
});
test('upstream failure produces unknown not zero',async()=>{
 const html=await renderBybitAccountReadonly('<main></main>',options,{...config,fetcher:async()=>new Response('error',{status:403})});
 assert.match(html,/Баланс неизвестен/);assert.doesNotMatch(html,/0 BTC/);
});
