import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePilotHashes, readPilotTransaction, buildPilotReport } from './mainnet-pilot-report.mjs';
const a='0x'+'a'.repeat(64), b='0x'+'b'.repeat(64), c='0x'+'c'.repeat(64);
const from='0x'+'d'.repeat(40), to='0x'+'e'.repeat(40);
const fixture={hash:a, status:'ok',block_number:123, timestamp:'2026-12-17T08:00:00Z',from:{hash:from},to:{hash:to},value:'1000000000000000001',fee:{type:'actual',value:'900719925474099312345'},private:'must not appear'};
const noPause=async()=>{};
test('reject invalid, duplicate or oversized inputs before any provider call',async()=>{
  for (const input of [[],Array(1),[a,a.toUpperCase().replace('0X','0x')],['https://example.invalid'],Array(21).fill(a)]) {
    assert.throws(()=>normalizePilotHashes(input));
    await assert.rejects(buildPilotReport(input,{read:()=>{throw Error('must not call')},pause:noPause}));
  }
  assert.deepEqual(normalizePilotHashes([a.toUpperCase().replace('0X','0x')]),[a]);
});
test('read fixed public route and preserve precision while excluding raw data',async()=>{
  const row=await readPilotTransaction(a,{fetcher:async(url,options)=>{
    assert.equal(url,'https://crypto-project-2026.onrender.com/api/mainnet/transactions/'+a);
    assert.equal(options.method,'GET'); assert.equal(options.redirect,'error');
    return Response.json(fixture);
  }});
  assert.deepEqual(row,{hash:a,result:'observed',status:'success',block:123,timestamp:'2026-12-17T08:00:00.000Z',from,to,declaredValueWei:'1000000000000000001',actualFeeWei:'900719925474099312345'});
});
test('unconfirmed, missing fields and mismatched hash are never invented',async()=>{
  let row=await readPilotTransaction(a,{fetcher:async()=>Response.json({hash:a,status:'ok',block_number:null,value:3,fee:{type:'maximum',value:'10'}})});
  assert.equal(row.status,'unknown'); assert.equal(row.declaredValueWei,null); assert.equal(row.actualFeeWei,null); assert.equal(row.timestamp,null);
  row=await readPilotTransaction(a,{fetcher:async()=>Response.json({...fixture,hash:b})});
  assert.deepEqual(row,{hash:a,result:'invalid_source'});
  row=await readPilotTransaction(a,{fetcher:async()=>Response.json({...fixture,status:'error'})});
  assert.equal(row.status,'failed'); assert.equal(row.actualFeeWei,fixture.fee.value);
});
test('404 and errors are distinct; rate limit stops remaining provider calls',async()=>{
  for (const [status,result] of [[404,'not_found'],[503,'unavailable'],[429,'rate_limited']]) {
    assert.deepEqual(await readPilotTransaction(a,{fetcher:async()=>Response.json({}, {status})}),{hash:a,result});
  }
  const calls=[];
  const report=await buildPilotReport([a,b,c],{pause:noPause,read:async hash=>{
    calls.push(hash); return hash===a?{hash,result:'not_found'}:{hash,result:'rate_limited'};
  }});
  assert.deepEqual(calls,[a,b]);
  assert.equal(report.complete,false); assert.equal(report.observed,0); assert.equal(report.requested,3);
  assert.deepEqual(report.transactions[2],{hash:c,result:'not_attempted',reason:'rate_limited'});
});
test('complete report uses exactly the requested hashes in original order',async()=>{
  const report=await buildPilotReport([a,b],{pause:noPause,read:hash=>readPilotTransaction(hash,{fetcher:async()=>Response.json({...fixture,hash})})});
  assert.equal(report.complete,true); assert.equal(report.observed,2);
  assert.deepEqual(report.transactions.map(row=>row.hash),[a,b]);
  assert.equal(report.network,'Ethereum Mainnet');
  assert.equal(JSON.stringify(report).includes('must not appear'),false);
});
