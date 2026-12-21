import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createPersonalTonWatchProof} from './personal-ton-watch-proof.mjs';
import {PERSONAL_WATCH_DOMAIN,proofDigest} from '../commercial/ton-owner-proof.mjs';
function fixtureAddress(){
 const b=Buffer.alloc(36,0);b[0]=0x51;b.fill(0x42,2,34);let crc=0;
 for(const x of b.subarray(0,34)){crc^=x<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}
 b.writeUInt16BE(crc,34);return b.toString('base64url');
}
test('personal TON diagnostics isolate rejection reasons without leaking proof data',async()=>{
 const original=console.info, events=[];console.info=s=>events.push(JSON.parse(s));
 try{
  let now=1700000000; const session='test-session-not-for-logs';const raw='0:'+'42'.repeat(32);
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  let failKey=false;
  const verifier=createPersonalTonWatchProof({address:fixtureAddress(),clock:()=>now,resolveTrustedKey:async()=>{if(failKey)throw Error('private provider error');return publicKey.export({format:'der',type:'spki'}).subarray(-32);}});
  const issue=()=>verifier.issue(session);
  const payload=issue().payload;
  const proof={payload,timestamp:now,domain:{value:PERSONAL_WATCH_DOMAIN,lengthBytes:Buffer.byteLength(PERSONAL_WATCH_DOMAIN)}};
  proof.signature=sign(null,proofDigest(raw,proof,{allowCandidate:true,domain:PERSONAL_WATCH_DOMAIN}),privateKey).toString('base64');
  const input={address:raw,network:'-239',proof};
  const failure={ownershipVerified:false,financialActivation:false,persisted:false};
  assert.deepEqual(await verifier.verify(session,{...input,address:'0:'+'43'.repeat(32)}),failure);
  assert.equal(events.at(-1).reason,'configured_address_mismatch');
  assert.deepEqual(await verifier.verify(session,{...input,network:'-3'}),failure);
  assert.equal(events.at(-1).reason,'network_mismatch');
  assert.deepEqual(await verifier.verify(session,{...input,proof:{...proof,domain:{value:'wrong.example',lengthBytes:13}}}),failure);
  assert.equal(events.at(-1).reason,'domain_mismatch');
  failKey=true;assert.deepEqual(await verifier.verify(session,input),failure);
  assert.equal(events.at(-1).reason,'trusted_key_resolution_failed');
  failKey=false;
  assert.deepEqual(await verifier.verify(session,input),{ownershipVerified:true,financialActivation:false,persisted:false,scope:'personal_watch_signature_only'});
  assert.equal(events.at(-1).reason,'accepted');
  assert.deepEqual(await verifier.verify(session,input),failure);
  assert.equal(events.at(-1).reason,'challenge_missing');
  issue();now+=301;assert.deepEqual(await verifier.verify(session,input),failure);
  assert.equal(events.at(-1).reason,'challenge_expired');
  const logs=JSON.stringify(events);
  for(const secret of [session,raw,payload,proof.signature,'private provider error'])assert.ok(!logs.includes(secret));
  assert.ok(events.every(e=>Object.keys(e).sort().join(',')==='event,reason,stage'));
 }finally{console.info=original;}
});
