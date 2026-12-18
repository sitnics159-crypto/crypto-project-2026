import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {candidateFromBybitRow,readBybitBtcCandidates,stageBybitBtcCandidates} from './bybit-btc-reconciliation.mjs';
const address='1BoatSLRHtKNngkdXEeobR76b53LETtpyT',txid='a'.repeat(64),now=1797500000000;
const row={coin:'BTC',chain:'BTC',toAddress:address,txID:txid,status:3,depositType:'0',travelRuleStatus:0,id:'1234',txIndex:'1',successAt:String(now-1000),confirmations:'6',depositFee:'',amount:'4.00000001'};
const inputs={address,txid,now};
test('four BTC amount converts exactly to satoshis',()=>{
 const c=candidateFromBybitRow(row,inputs);assert.equal(c.amountAtomic,'400000001');assert.equal(c.reviewRequired,true);assert.equal(c.decimals,8);
});
test('rejects wrong chain/address, unconfirmed/rollback, holds and ambiguous amounts',()=>{
 for(const patch of [{chain:'BSC'},{coin:'USDT'},{toAddress:'wrong'},{txID:'b'.repeat(64)},{status:1},{status:7},{status:70011},{depositType:'20'},{travelRuleStatus:2},{amount:'1e-8'},{amount:'0.000000001'},{amount:'0'},{amount:'21000001'},{depositFee:'0.1'},{successAt:String(now+1)},{confirmations:'0'},{txIndex:'-1'}])assert.equal(candidateFromBybitRow({...row,...patch},inputs),null);
});
const mock=async(url,opts)=>{
 assert.equal(url.origin,'https://api.bybit.com');assert.equal(url.pathname,'/v5/asset/deposit/query-record');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
 assert.equal(opts.headers['X-BAPI-SIGN'],createHmac('sha256','fixture-secret').update(String(now)+'fixture-key5000'+url.searchParams.toString()).digest('hex'));
 return Response.json({retCode:0,result:{rows:[row],nextPageCursor:''}});
};
const config={enabled:true,apiKey:'fixture-key',apiSecret:'fixture-secret',...inputs,fetcher:mock};
test('signed read-only call, defaults disabled, refuses failed or incomplete pages',async()=>{
 assert.equal((await readBybitBtcCandidates(config)).length,1);
 await assert.rejects(readBybitBtcCandidates({...config,enabled:false}));
 await assert.rejects(readBybitBtcCandidates({...config,fetcher:async()=>Response.json({retCode:0,result:{rows:[row],nextPageCursor:'next'}})}));
 await assert.rejects(readBybitBtcCandidates({...config,fetcher:async()=>Response.json({retCode:10002})}));
});
test('staging writes candidates only, flags conflicts and never credits finance',async()=>{
 const calls=[];const db={connect:async()=>({query:async(sql,values)=>{calls.push({sql,values});return {rowCount:1};},release(){}})};
 assert.deepEqual(await stageBybitBtcCandidates({...config,db}),{candidates:1,financialActivation:false,reviewRequired:true});
 assert.match(calls[1].sql,/INSERT INTO owner_finance.bybit_btc_candidates/);
 assert.doesNotMatch(calls[1].sql,/owner_finance\.receipts|subscriptions/i);
 assert.equal(calls[1].values[4],'400000001');
 await assert.rejects(stageBybitBtcCandidates({...config,db:{connect:async()=>({query:async()=>({rowCount:0}),release(){}})}}),/Conflicting/);
});
