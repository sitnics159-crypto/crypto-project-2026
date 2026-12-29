import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeIndependentUsd,readIndependentUsd} from './independent-usd.mjs';
import {createPersonalWalletStore} from './personal-wallet-store.mjs';
const row={provider:'paypal',currency:'USD',amount:'10.00',observed_at:'2026-01-01T00:00:00Z'};
test('saved proof and historical observations never become confirmed funds',()=>{
 const a=summarizeIndependentUsd({rows:[row,{...row,provider:'maib'},{...row,currency:'USDC'},{...row,provider:'test'}],ownerProofStatus:'saved',now:Date.parse('2026-01-03')});
 assert.equal(a.ownerSignaturePreviouslyVerified,true);assert.equal(a.observations.length,1);assert.equal(a.observations[0].stale,true);assert.equal(a.observations[0].contributesToBalance,false);assert.equal(a.verifiedBalance,null);assert.equal(a.receiptVerification,'awaiting_trusted_issuer');assert.equal(a.receiptVerificationDetails.liveVerificationEnabled,false);assert.equal(a.transfersEnabled,false);
});
test('unknown, duplicate and corrupt rows fail closed',()=>{
 for(const rows of [null,[row,row],[{...row,amount:'1e9'}],[{...row,observed_at:'2999-01-01T00:00:00Z'}]]){
 const x=summarizeIndependentUsd({rows});assert.equal(x.observations.length,0);assert.equal(x.verifiedBalance,null);assert.notEqual(x.ledgerStatus,'available');
 }
});
test('own read requires authenticated owner, no external providers',async()=>{
 const calls=[];
 const result=await readIndependentUsd({ownerId:'owner',store:{readUsdSnapshots:async id=>{calls.push(id);return [row];}},ownerService:{restore:async id=>{calls.push(id);return false;}}});
 assert.deepEqual(calls,['owner','owner']);assert.equal(result.ownerProofStatus,'awaiting');assert.equal(result.providerDependency,'optional');assert.equal(result.verifiedBalance,null);
 await assert.rejects(readIndependentUsd({ownerId:''}));
});
test('database and proof errors separated and sanitized',async()=>{
 const x=await readIndependentUsd({ownerId:'owner',store:{readUsdSnapshots:()=>{throw Error('secret')}},ownerService:{restore:()=>{throw Error('secret')}}});
 assert.equal(x.ledgerStatus,'unavailable');assert.equal(x.ownerProofStatus,'unavailable');assert.doesNotMatch(JSON.stringify(x),/secret/);
});
test('Neon query has bound owner ID and exact allowed fiat source, no writes',async()=>{
 const store=createPersonalWalletStore({withTransaction:async fn=>fn({query:async(sql,params)=>{assert.match(sql,/^SELECT /);assert.match(sql,/WHERE owner_id=\$1 AND currency='USD' AND provider='paypal'/);assert.deepEqual(params,['fixture']);return {rows:[row]};}})});
 assert.deepEqual(await store.readUsdSnapshots('fixture'),[row]);
});

test('receipt store is opt-in, owner-bound, read-only, and reports evidence separately',async()=>{
 const calls=[];
 const tx=async fn=>fn({query:async(sql,params)=>{
   calls.push({sql,params});
   return {rowCount:1,rows:[{record_count:'1',review_required_minor:'1000'}]};
 }});
 const off=createPersonalWalletStore({withTransaction:tx});
 assert.equal(off.readUsdReceiptEvidence,undefined);
 const store=createPersonalWalletStore({withTransaction:tx,receiptEvidenceReadEnabled:true});
 const result=await readIndependentUsd({ownerId:'fixture',store:{readUsdReceiptEvidence:store.readUsdReceiptEvidence}});
 assert.equal(calls.length,1);
 assert.match(calls[0].sql,/^SELECT count\(\*\)/);
 assert.match(calls[0].sql,/WHERE owner_id=\$1/);
 assert.deepEqual(calls[0].params,['fixture']);
 assert.deepEqual(result.receiptEvidence,{status:'evidence_review_only',recordCount:'1',reviewRequiredEvidenceMinor:'1000',contributesToBalance:false});
 assert.equal(result.verifiedBalance,null);assert.equal(result.paymentsEnabled,false);assert.equal(result.transfersEnabled,false);
});
test('receipt evidence unavailable or malformed is never zero or verified funds',async()=>{
 for(const readUsdReceiptEvidence of [undefined,()=>{throw Error('secret')},async()=>({status:'evidence_review_only',recordCount:'0',reviewRequiredEvidenceMinor:'1000',contributesToBalance:false})]){
  const result=await readIndependentUsd({ownerId:'fixture',store:{readUsdReceiptEvidence}});
  assert.equal(result.receiptEvidence.status,readUsdReceiptEvidence?'storage_unavailable':'not_configured');
  assert.equal(result.receiptEvidence.recordCount,null);assert.equal(result.verifiedBalance,null);
  assert.doesNotMatch(JSON.stringify(result),/secret/);
 }
});
