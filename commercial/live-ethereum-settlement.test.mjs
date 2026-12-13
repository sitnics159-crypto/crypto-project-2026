import test from 'node:test';
import assert from 'node:assert/strict';
import {settleReservedEthereum} from './live-ethereum-settlement.mjs';
const id='00000000-0000-4000-8000-000000000001';
const ref='a'.repeat(64), hash='0x'+ref, blockHash='0x'+'b'.repeat(64), recipient='0x'+'c'.repeat(40);
const reservation={channel:'ethereum',asset:'ETH',recipient,amount_atomic:'100',expected_reference:ref};
function fixture({wrongAmount=false,changed=false,fail=false}={}){
 const calls=[]; let released=false;
 const pool={query:async()=>({rows:[reservation]}),connect:async()=>({release(){released=true;},async query(sql,args){
 calls.push(sql);
 if(sql.startsWith('SELECT id'))return {rowCount:1};
 if(sql.includes('FROM commercial.live_invoice_reservations'))return {rows:[changed?{...reservation,amount_atomic:'101'}:reservation]};
 if(sql.includes('INSERT INTO commercial_receipts.inbox'))return {rowCount:1,rows:[{receipt_key:'ethereum:1:'+hash}]};
 if(sql.includes('activate_live_invoice')){if(fail)throw Error('Settlement rejected');assert.deepEqual(args,[id,'ethereum:1:'+hash,ref,recipient,'2023-11-14T22:13:20.000Z']);return {rows:[{subscription_id:id}]};}
 return {rowCount:1};
 }})};
 const fetcher=async(_,opts)=>{const q=JSON.parse(opts.body);const values={eth_chainId:'0x1',eth_getTransactionByHash:{hash,to:recipient,value:wrongAmount?'0x65':'0x64',input:'0x',blockNumber:'0x10',blockHash},eth_getTransactionReceipt:{transactionHash:hash,to:recipient,status:'0x1',blockNumber:'0x10',blockHash},eth_getBlockByNumber:q.params[0]==='finalized'?{number:'0x11'}:{number:'0x10',hash:blockHash,timestamp:'0x6553f100'}};return new Response(JSON.stringify({jsonrpc:'2.0',id:q.id,result:values[q.method]}));};
 return {pool,fetcher,calls,released:()=>released};
}
test('settles verified evidence in one transaction',async()=>{const f=fixture();assert.deepEqual(await settleReservedEthereum(f.pool,id,{fetcher:f.fetcher}),{status:'settled',subscriptionId:id});assert.equal(f.calls.at(-1),'COMMIT');assert.ok(f.released());});
test('wrong amount never opens transaction',async()=>{const f=fixture({wrongAmount:true});assert.deepEqual(await settleReservedEthereum(f.pool,id,{fetcher:f.fetcher}),{status:'unverified'});assert.deepEqual(f.calls,[]);});
for(const option of ['changed','fail'])test('rolls back '+option,async()=>{const f=fixture({[option]:true});await assert.rejects(settleReservedEthereum(f.pool,id,{fetcher:f.fetcher}));assert.equal(f.calls.at(-1),'ROLLBACK');assert.ok(f.released());});
