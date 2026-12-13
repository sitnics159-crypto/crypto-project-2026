import test from 'node:test';
import assert from 'node:assert/strict';
import {readTransfers} from './transfers.mjs';
const a='0x'+'a'.repeat(40),b='0x'+'b'.repeat(40),h='0x'+'1'.repeat(64);
const row={transaction_hash:h,log_index:1,from:{hash:a},to:{hash:b},token:{type:'ERC-20',address_hash:b,symbol:'TEST',decimals:'18'},total:{value:'1000000000000000001'}};
test('filter direction, exact amounts and distinct log indexes',async()=>{
 const items=[row,{...row,log_index:2,from:{hash:b},to:{hash:a}},{...row,log_index:3,to:{hash:a}},row];
 for(const [filter,count] of [['all',3],['in',1],['out',1]]){
 const r=await readTransfers('sepolia',a,filter,{fetcher:async(url,opts)=>{
 const u=new URL(url);assert.equal(u.searchParams.get('filter'),filter==='all'?null:filter==='in'?'to':'from');assert.equal(opts.credentials,'omit');
 return Response.json({items,next_page_params:null});
 }});
 assert.equal(r.rows.length,count);assert.equal(r.rows[0].amount,'1.000000000000000001');assert.equal(r.testnet,true);
 }
});
test('reject unsupported network and failed provider',async()=>{
 await assert.rejects(readTransfers('shadownet',a,'all',{fetcher:()=>assert.fail()}));
 await assert.rejects(readTransfers('ethereum',a,'all',{fetcher:async()=>new Response('',{status:429})}));
});
