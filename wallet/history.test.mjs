import test from 'node:test';
import assert from 'node:assert/strict';
import {readPublicHistory} from './history.mjs';
const a='0x'+'a'.repeat(40),b='0x'+'b'.repeat(40),hash='0x'+'1'.repeat(64);
const row={hash,from:{hash:a},to:{hash:b},value:'1000000000000000001',status:'error',timestamp:'2026-01-01T00:00:00Z'};
test('history is scoped, deduplicated, exact and not a receipt claim',async()=>{
 const r=await readPublicHistory('sepolia',a,{fetcher:async(url,opts)=>{
  assert.match(url,/api\/sepolia\/addresses\/0x[a-f0-9]{40}\/transactions$/);
  assert.equal(opts.credentials,'omit');
  return Response.json({items:[row,row,{...row,hash:'0x'+'2'.repeat(64),from:{hash:b}}],next_page_params:{index:1}});
 }});
 assert.equal(r.rows.length,1);assert.equal(r.rows[0].value,'1.000000000000000001');assert.equal(r.rows[0].status,'error');assert.equal(r.rows[0].direction,'out');assert.equal(r.incomplete,true);assert.equal(r.hasMore,true);assert.equal(r.testnet,true);
});
test('reject unsupported networks, bad response and provider failures',async()=>{
 await assert.rejects(readPublicHistory('shadownet',a,{fetcher:()=>assert.fail()}));
 await assert.rejects(readPublicHistory('ethereum',a,{fetcher:async()=>Response.json({items:[]})}));
 await assert.rejects(readPublicHistory('ethereum',a,{fetcher:async()=>new Response('',{status:429})}));
});
