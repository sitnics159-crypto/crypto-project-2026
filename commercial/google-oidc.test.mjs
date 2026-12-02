import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGoogleCredentialVerifier} from './google-oidc.mjs';
const clientId='test.apps.googleusercontent.com';
const nonce='a'.repeat(64);
const claims=()=>({iss:'accounts.google.com',aud:clientId,sub:'subject',exp:Math.floor(Date.now()/1000)+600,nonce});
function setup(overrides={},options={}) {
 const p={...claims(),...overrides};
 let consumed=false;
 const verify=createGoogleCredentialVerifier({clientId,client:{async verifyIdToken(args){
  assert.deepEqual(args,{idToken:'test-token',audience:clientId});
  return {getPayload:()=>p};
 }},consumeNonce:async(req,n)=>{if(consumed||req.session!=='trusted'||n!==nonce)return false;consumed=true;return true;},...options});
 return verify;
}
const request={credential:'test-token',session:'trusted'};
test('verified claims normalized and replay rejected',async()=>{
 const verify=setup();
 const result=await verify(request);
 assert.equal(result.iss,'https://accounts.google.com');
 assert.equal(result.sub,'subject');
 assert.equal(await verify(request),null);
});
test('reject wrong claims',async()=>{
 for(const p of [{iss:'evil.example'},{aud:'wrong'},{azp:'wrong'},{sub:''},{sub:123},{exp:0},{exp:Infinity},{nonce:undefined},{nonce:'b'.repeat(64)}]){
  assert.equal(await setup(p)(request),null);
 }
});
test('reject missing configuration and verifier failures',async()=>{
 for(const opts of [{client:null},{clientId:''},{consumeNonce:null},{client:{verifyIdToken:async()=>{throw Error('invalid signature')}}},{consumeNonce:async()=>{throw Error('storage failure')}}]){
  assert.equal(await setup({},opts)(request),null);
 }
});
test('reject malformed credentials and wrong browser session',async()=>{
 for(const req of [null,{}, {credential:123},{credential:'x'.repeat(16385)},{...request,session:'wrong'}]){
  assert.equal(await setup()(req),null);
 }
});
