import test from 'node:test';
import assert from 'node:assert/strict';
import {formatAtomic,parseTonAccount,parseToken,parseIncoming,TON_OWNER,TON_RECEIVE,USDT_MASTER,readTonPreview} from './ton-preview.mjs';
test('exact amounts and canonical token identity',()=>{assert.equal(formatAtomic('12345678901234567890',6),'12345678901234.56789');assert.throws(()=>formatAtomic('-1',6));assert.throws(()=>parseToken({jetton:{address:'fake',decimals:6},balance:'0'}));assert.equal(parseToken({jetton:{address:USDT_MASTER,decimals:6},wallet_address:{address:TON_OWNER},balance:'1234567'}),'1.234567');});
test('incoming candidates only, never credits',()=>{const t={destination:TON_OWNER,jetton_master:USDT_MASTER,transaction_aborted:false,transaction_now:1700000000,transaction_hash:'A'.repeat(43)+'=',amount:'1234567'};assert.equal(parseIncoming({jetton_transfers:[t,{...t,transaction_aborted:true},{...t,destination:'other'}]}).length,1);assert.throws(()=>parseIncoming({jetton_transfers:[{...t,amount:'-1'}]}));});
test('provider failure is not zero',async()=>{assert.deepEqual(await readTonPreview({fetcher:async()=>new Response('',{status:503})}),{ton:null,usdt:null,incoming:null});});

test('provider balance representations preserve exact amounts and identity',()=>{
 assert.equal(parseTonAccount({address:TON_OWNER,status:'uninit',balance:'1234567890'}),'1.23456789');
 assert.equal(parseTonAccount({address:TON_OWNER,status:'active',balance:0}),'0');
 assert.throws(()=>parseTonAccount({address:'other',status:'active',balance:0}));
 assert.throws(()=>parseTonAccount({address:TON_OWNER,status:'active',balance:Number.MAX_SAFE_INTEGER+1}));
 assert.equal(parseToken({jetton:{address:USDT_MASTER,decimals:6},wallet_address:{address:TON_OWNER},balance:1234567}),'1.234567');
});

test('successful empty filtered jetton index is zero, not a transport failure',async()=>{
 const result=await readTonPreview({fetcher:async url=>{
 if(url.includes('/jettons/'))return new Response('',{status:404});
 if(url.includes('/jetton/wallets?'))return Response.json({jetton_wallets:[]});
 if(url.includes('/jetton/transfers?'))return Response.json({jetton_transfers:[]});
 return Response.json({address:TON_OWNER,status:'active',balance:'0'});
 }});assert.deepEqual(result,{ton:'0',usdt:'0',incoming:[]});
});

test('read-only TON address matches the designated public address',()=>{
 const b=Buffer.from(TON_RECEIVE,'base64url');
 assert.equal(b.length,36);
 assert.equal(TON_OWNER,'0:'+b.subarray(2,34).toString('hex'));
 assert.equal(TON_RECEIVE,'UQDquureq0bhyvYztcq22PmTn_WkBVptzyoPT-VMQ3wkyFDm');
});
