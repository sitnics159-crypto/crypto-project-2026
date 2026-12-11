import test from 'node:test';
import assert from 'node:assert/strict';
import {createNeonAccount} from './neon-account.mjs';

const origin='https://crypto-project-2026.onrender.com',email='owner@example.invalid';
function fixture({enabled=true,user={},session={},authenticated=true}={}){
 const calls=[];
 const handler=createNeonAccount({origin,assets:new Map(),googleEnabled:true,identityOnly:true,financeOwnerEmail:email,
  proxy:async()=>Response.json(authenticated?{user:{id:'u',email,emailVerified:true,...user},session:{id:'session-a',userId:'u',...session}}:null),
  ethereumChallenge:enabled?{issue:(id,address)=>{calls.push(['issue',id,address]);return{message:'one-time-message',expiresAt:300};},verify:(id,input)=>{calls.push(['verify',id,input]);return input.signature==='valid';}}:null});
 return {calls,handler,request:(path,body={},source=origin)=>handler(new Request(origin+'/api/account/ethereum/'+path,{method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(body)}))};
}
const address='0x'+'12'.repeat(20);
test('owner session receives a one-time challenge and signature-only verification',async()=>{
 const f=fixture();const issued=await f.request('challenge',{address});assert.equal(issued.status,200);assert.deepEqual(await issued.json(),{message:'one-time-message',expiresAt:300});
 const verified=await f.request('verify',{address,signature:'valid'});assert.equal(verified.status,200);assert.deepEqual(await verified.json(),{verified:true,scope:'signature_only',financialActivation:false});
 assert.deepEqual(f.calls,[['issue','session-a',address],['verify','session-a',{address,signature:'valid'}]]);
});
test('Ethereum proof endpoints fail closed when disabled or unauthenticated',async()=>{
 assert.equal((await fixture({enabled:false}).request('challenge',{address})).status,404);
 assert.equal((await fixture({authenticated:false}).request('challenge',{address})).status,401);
});
test('non-owner, banned, unverified and invalid sessions cannot issue challenges',async()=>{
 for(const options of [{user:{email:'other@example.invalid'}},{user:{banned:true}},{user:{emailVerified:false}},{session:{id:''}}]){
  const f=fixture(options);const r=await f.request('challenge',{address});assert.notEqual(r.status,200);assert.equal(f.calls.length,0);
 }
});
test('cross-origin, malformed payload and unsupported method are rejected',async()=>{
 const f=fixture();assert.equal((await f.request('challenge',{address},'https://evil.invalid')).status,403);
 assert.equal((await f.request('challenge',{})).status,400);
 const get=await f.handler(new Request(origin+'/api/account/ethereum/challenge',{method:'GET',headers:{origin}}));assert.equal(get.status,405);
});
test('signature verification never activates commercial payments',async()=>{
 const f=fixture();const r=await f.request('verify',{address,signature:'invalid'});assert.equal(r.status,403);
 assert.deepEqual(await r.json(),{verified:false,scope:'signature_only',financialActivation:false});
});
