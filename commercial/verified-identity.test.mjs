import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerifiedIdentity} from './verified-identity.mjs';
const userId='12345678-1234-4234-8234-123456789abc';
const issuer='https://identity.example.invalid';
const audience='crypto-project-test';
const claims=()=>({iss:issuer,aud:audience,sub:'verified-subject',exp:Math.floor(Date.now()/1000)+300});
test('trusted subject mapping ignores request identity',async()=>{
 const auth=createVerifiedIdentity({issuer,audience,verifyCredential:async()=>claims(),resolveIdentity:async(i,s)=>{
  assert.equal(i,issuer);assert.equal(s,'verified-subject');return {userId};
 }});
 assert.deepEqual(await auth({userId:'spoofed'}),{userId});
});
test('invalid claims never reach identity mapping',async()=>{
 for(const invalid of [null,{...claims(),iss:'wrong'},{...claims(),aud:'wrong'},{...claims(),sub:''},{...claims(),sub:'x'.repeat(256)},{...claims(),exp:0},{...claims(),exp:'9999999999'},{...claims(),exp:NaN}]){
  let calls=0;
  const auth=createVerifiedIdentity({issuer,audience,verifyCredential:async()=>invalid,resolveIdentity:async()=>{calls++;return {userId};}});
  assert.equal(await auth({}),null);assert.equal(calls,0);
 }
});
test('missing adapters, rejected credentials and invalid mappings fail closed',async()=>{
 assert.equal(await createVerifiedIdentity()({}),null);
 for(const resolveIdentity of [async()=>null,async()=>({userId:'bad'}),async()=>{throw Error('db');}]){
  assert.equal(await createVerifiedIdentity({issuer,audience,verifyCredential:async()=>claims(),resolveIdentity})({}),null);
 }
 assert.equal(await createVerifiedIdentity({issuer,audience,verifyCredential:async()=>{throw Error('signature');},resolveIdentity:async()=>({userId})})({}),null);
});
