import test from 'node:test';
import assert from 'node:assert/strict';
import {OWNER,CUTOFF,selectCandidates,screenNewReceipts} from './ton-new-receipt-screen.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
const t={destination:OWNER,jetton_master:USDT_MASTER,transaction_aborted:false,transaction_now:CUTOFF+1,transaction_hash:Buffer.alloc(32,1).toString('base64'),amount:'1000000'};
test('history, wrong recipient, wrong token, abort and duplicates excluded',()=>{assert.equal(selectCandidates({jetton_transfers:[t,t,{...t,transaction_now:CUTOFF-1},{...t,destination:'other'},{...t,jetton_master:'other'},{...t,transaction_aborted:true}]},CUTOFF+2).length,1);assert.throws(()=>selectCandidates({jetton_transfers:[t,{...t,amount:'2000000'}]},CUTOFF+2));});
test('screening never credits even with positive evidence',async()=>{const r=await screenNewReceipts({now:CUTOFF+2,fetcher:async()=>new Response(JSON.stringify({jetton_transfers:[t]})),screen:async()=> 'candidate'});assert.equal(r.rows[0].status,'candidate');assert.equal(r.complete,false);assert.equal(r.status,'screened_only');});
test('unavailable source fails closed',async()=>{await assert.rejects(screenNewReceipts({fetcher:async()=>new Response('',{status:503})}));});
