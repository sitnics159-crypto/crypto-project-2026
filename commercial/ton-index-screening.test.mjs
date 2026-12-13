import {test} from 'node:test';
import assert from 'node:assert/strict';
import {screenTonReceipt,USDT_MASTER} from './ton-index-screening.mjs';
const input={channel:'ton',currency:'USDT',network:'mainnet',amount:'1000000',reference:'ab'.repeat(32)};
const recipient='0:'+'cd'.repeat(32);
const row={transaction_hash:Buffer.from(input.reference,'hex').toString('base64'),destination:recipient,jetton_master:USDT_MASTER,amount:input.amount,transaction_aborted:false};
const fetcher=(rows)=>async()=>new Response(JSON.stringify({jetton_transfers:rows}));
test('indexed match is only a candidate',async()=>{assert.equal(await screenTonReceipt(input,recipient,{fetcher:fetcher([row])}),'candidate');});
test('reject wrong token, recipient, amount, aborted and duplicate',async()=>{for(const rows of [[{...row,jetton_master:recipient}],[{...row,destination:USDT_MASTER}],[{...row,amount:'1'}],[{...row,transaction_aborted:true}],[row,row],[]])assert.equal(await screenTonReceipt(input,recipient,{fetcher:fetcher(rows)}),'unverified');});
test('fail closed on API failure',async()=>{assert.equal(await screenTonReceipt(input,recipient,{fetcher:async()=>({ok:false})}),'unavailable');});

test('reject oversized and malformed index bodies',async()=>{for(const body of ['x'.repeat(4*1024*1024+1),'{'])assert.equal(await screenTonReceipt(input,recipient,{fetcher:async()=>new Response(body)}),'unavailable');});
