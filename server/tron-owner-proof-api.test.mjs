import test from 'node:test';
import assert from 'node:assert/strict';
import {createNeonAccount} from './neon-account.mjs';
import {TRON_OWNER as OWNER} from '../wallet/tron-signing.mjs';
const origin='https://crypto-project-2026.onrender.com',email='owner@example.invalid';
function fixture({enabled=true,authenticated=true,user={},registryAvailable=true,registryConflict=false}={}){
 const calls=[];
 const handler=createNeonAccount({origin,assets:new Map(),googleEnabled:true,identityOnly:true,financeOwnerEmail:email,
 proxy:async()=>Response.json(authenticated?{user:{id:'u',email,emailVerified:true,...user},session:{id:'s',userId:'u'}}:null),
 tronChallenge:enabled?{issue:(id,address)=>{calls.push(['issue',id,address]);return{message:'fresh',expiresAt:300};},verify:(id,input)=>{calls.push(['verify',id,input]);return input.signature==='valid';}}:null,
 walletRegistry:registryAvailable?{record:async(...args)=>{calls.push(['record',...args]);if(registryConflict)throw Object.assign(Error('conflict'),{code:'wallet_registry_conflict'});}}:null});
 return {calls,request:(action,body,source=origin)=>handler(new Request(origin+'/api/account/tron/'+action,{method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(body)}))};
}
test('TRON proof requires owner authentication, registry and same origin',async()=>{
 for(const [options,code] of [[{enabled:false},404],[{registryAvailable:false},404],[{authenticated:false},401],[{user:{email:'other@example.invalid'}},403],[{user:{emailVerified:false}},403]]){
  const f=fixture(options);assert.equal((await f.request('challenge',{address:OWNER})).status,code);assert.deepEqual(f.calls,[]);
 }
 const f=fixture();assert.equal((await f.request('challenge',{address:OWNER},'https://evil.invalid')).status,403);
 assert.equal((await f.request('challenge',{})).status,400);
});
test('only verified signatures are persisted; financial activation stays false',async()=>{
 const f=fixture();assert.equal((await f.request('challenge',{address:OWNER})).status,200);
 const invalid=await f.request('verify',{address:OWNER,signature:'invalid'});
 assert.equal(invalid.status,403);assert.deepEqual(await invalid.json(),{verified:false,scope:'signature_only',financialActivation:false,persisted:false});
 assert.equal(f.calls.some(c=>c[0]==='record'),false);
 const valid=await f.request('verify',{address:OWNER,signature:'valid'});
 assert.equal(valid.status,200);assert.deepEqual(await valid.json(),{verified:true,scope:'signature_only',financialActivation:false,persisted:true});
 assert.deepEqual(f.calls.at(-1),['record','u','tron',OWNER]);
});

test('existing registry address conflict is explicit and never activates finance',async()=>{
 const f=fixture({registryConflict:true});
 const response=await f.request('verify',{address:OWNER,signature:'valid'});
 assert.equal(response.status,409);
 assert.deepEqual(await response.json(),{error:'wallet_registry_conflict',verified:false,scope:'signature_only',financialActivation:false,persisted:false});
});
