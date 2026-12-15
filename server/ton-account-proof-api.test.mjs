import test from 'node:test';
import assert from 'node:assert/strict';
import {OWNER} from '../commercial/ton-owner-proof.mjs';
import {createNeonAccount} from './neon-account.mjs';
const origin='https://crypto-project-2026.onrender.com';
const email='owner@example.invalid';
function fixture({enabled=true,user={},session={},authenticated=true,walletRegistry=null}={}){
 const calls=[];
 const handler=createNeonAccount({origin,assets:new Map(),googleEnabled:true,identityOnly:true,financeOwnerEmail:email,walletRegistry,proxy:async()=>Response.json(authenticated?{user:{id:'u',email,emailVerified:true,...user},session:{id:'session-a',userId:'u',...session}}:null),tonChallenge:enabled?{issue:id=>{calls.push(['issue',id]);return {payload:'challenge',expiresAt:123};},verify:async(id,input)=>{calls.push(['verify',id,input]);return input.proof==='valid';}}:null});
 return {calls,request:(path='challenge',body={},source=origin,method='POST')=>handler(new Request(origin+'/api/account/ton/'+path,{method,headers:{origin:source,'content-type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})}))};
}
test('owner session can issue and verify, without enabling financial authority',async()=>{const f=fixture();assert.equal((await f.request()).status,200);const r=await f.request('verify',{address:OWNER,proof:'valid'});assert.equal(r.status,200);assert.deepEqual(await r.json(),{verified:true,scope:'signature_only',financialActivation:false});assert.deepEqual(f.calls,[['issue','session-a'],['verify','session-a',{address:OWNER,proof:'valid'}]]);});
test('disabled API is unavailable',async()=>assert.equal((await fixture({enabled:false}).request()).status,404));
test('unauthenticated and unverified users cannot issue',async()=>{assert.equal((await fixture({authenticated:false}).request()).status,401);assert.equal((await fixture({user:{emailVerified:false}}).request()).status,403);});
test('non-owner, banned and invalid sessions cannot issue',async()=>{for(const o of [{user:{email:'other@example.invalid'}},{user:{banned:true}},{session:{id:''}}]){const f=fixture(o);assert.equal((await f.request()).status,403);assert.equal(f.calls.length,0);}});
test('cross-origin, GET and unexpected issue payload rejected',async()=>{const f=fixture();assert.equal((await f.request('challenge',{},'https://example.invalid')).status,403);assert.equal((await f.request('challenge',{},origin,'GET')).status,405);assert.equal((await f.request('challenge',{extra:true})).status,400);assert.equal(f.calls.length,0);});
test('invalid proof cannot activate payment',async()=>{const f=fixture();const r=await f.request('verify',{proof:'invalid'});assert.equal(r.status,403);assert.equal((await r.json()).financialActivation,false);});

test('candidate proof never enters financial registry',async()=>{const records=[];const f=fixture({walletRegistry:{record:async(...args)=>records.push(args)}});const address='0:'+'a'.repeat(64);await f.request();const r=await f.request('verify',{address,proof:'valid'});assert.equal(r.status,200);assert.deepEqual(await r.json(),{verified:true,scope:'signature_only',financialActivation:false,persisted:false,candidateVerified:true,financialAddressMatch:false});assert.deepEqual(records,[]);});
test('configured owner still enters registry',async()=>{const records=[];const f=fixture({walletRegistry:{record:async(...args)=>records.push(args)}});await f.request();const r=await f.request('verify',{address:OWNER,proof:'valid'});assert.equal(r.status,200);assert.equal((await r.json()).persisted,true);assert.deepEqual(records,[['u','ton',OWNER]]);});

test('owner can cancel the exact published handoff from another session, not another nonce',async()=>{
 const calls=[];
 const pending=new Map();
 let next=0;
 const handler=createNeonAccount({origin,assets:new Map(),googleEnabled:true,identityOnly:true,financeOwnerEmail:email,
  proxy:async req=>{
   const session=req.headers.get('cookie');
   if(!session)return Response.json(null);
   const other=session==='other';
   return Response.json({user:{id:other?'other':'u',email:other?'other@example.invalid':email,emailVerified:true},session:{id:session,userId:other?'other':'u'}});
  },tonChallenge:{
   issue:id=>{const payload=(++next).toString(16).padStart(64,'0');pending.set(id,payload);return {payload,expiresAt:Math.floor(Date.now()/1000)+300};},
   cancel:id=>{calls.push(id);pending.delete(id);},
   verify:async(id,input)=>pending.get(id)===input.proof?.payload
  }});
 const request=(session,path,body,method='POST')=>handler(new Request(origin+'/api/account/ton/'+path,{method,headers:{origin,cookie:session,'content-type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})}));
 const {payload}=await (await request('desktop','challenge',{})).json();
 const makeLink=nonce=>{
  const link=new URL('https://app.tonkeeper.com/ton-connect');
  link.searchParams.set('v','2');link.searchParams.set('id','a'.repeat(64));link.searchParams.set('r',JSON.stringify({manifestUrl:origin+'/tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:nonce}]}));return link.href;
 };
 assert.equal((await request('mobile','handoff',{cancel:true,payload})).status,409); // unpublished
 assert.equal((await request('desktop','handoff',{link:makeLink(payload)})).status,200);
 assert.equal((await request('mobile','challenge',{})).status,409);
 assert.equal((await request('other','handoff',{cancel:true,payload})).status,403);
 assert.equal((await request('mobile','handoff',{cancel:true})).status,409);
 assert.equal((await request('mobile','handoff',{cancel:true,payload:'f'.repeat(64)})).status,409);
 assert.deepEqual(calls,[]);
 assert.equal((await request('mobile','handoff',{cancel:true,payload})).status,200);
 assert.deepEqual(calls,['desktop']);
 assert.equal((await request('desktop','verify',{address:OWNER,proof:{payload}})).status,403);
 const fresh=await (await request('mobile','challenge',{})).json();
 assert.notEqual(fresh.payload,payload);
 assert.equal((await request('desktop','handoff',{cancel:true,payload})).status,409);
 assert.equal(pending.get('mobile'),fresh.payload);
});
