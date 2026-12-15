import test from 'node:test';
import assert from 'node:assert/strict';
import {OWNER} from '../commercial/ton-owner-proof.mjs';
import {createNeonAccount} from './neon-account.mjs';
const origin='https://crypto-project-2026.onrender.com';
const email='owner@example.invalid';
function fixture({enabled=true,user={},session={},authenticated=true,walletRegistry=null,assets=new Map(),loadFinance}={}){
 const calls=[];
 const handler=createNeonAccount({origin,assets,googleEnabled:true,identityOnly:true,financeOwnerEmail:email,walletRegistry,loadFinance,proxy:async()=>Response.json(authenticated?{user:{id:'u',email,emailVerified:true,...user},session:{id:'session-a',userId:'u',...session}}:null),tonChallenge:enabled?{issue:id=>{calls.push(['issue',id]);return {payload:'challenge',expiresAt:123};},verify:async(id,input)=>{calls.push(['verify',id,input]);return input.proof==='valid';}}:null});
 return {calls,request:(path='challenge',body={},source=origin,method='POST')=>handler(new Request(origin+(path.startsWith('/')?path:'/api/account/ton/'+path),{method,headers:{origin:source,'content-type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})}))};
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

const ownershipPath='/api/account/wallet/ownership';
test('read-only ownership endpoint returns the verified owner record without a finance-ledger query',async()=>{
 const reads=[],rows=[{network:'ton',address:OWNER,verified_at:'2026-12-15T22:30:26Z'}];
 const f=fixture({walletRegistry:{read:async id=>{reads.push(id);return rows;}},loadFinance:async()=>{throw Error('ledger must not be queried');}});
 const r=await f.request(ownershipPath,{},origin,'GET');
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{ownership:rows,financialActivation:false});
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.deepEqual(reads,['u']);assert.deepEqual(f.calls,[]);
});
test('ownership read fails closed when signed out, wrong owner, wrong method or unavailable',async()=>{
 const walletRegistry={read:async()=>{throw Error('db offline');}};
 for(const [options,expected] of [[{authenticated:false,walletRegistry},401],[{user:{email:'other@example.invalid'},walletRegistry},403],[{user:{banned:true},walletRegistry},403],[{user:{emailVerified:false},walletRegistry},403],[{walletRegistry},503],[{},503]]){
  assert.equal((await fixture(options).request(ownershipPath,{},origin,'GET')).status,expected);
 }
 assert.equal((await fixture({walletRegistry}).request(ownershipPath,{},'https://other.example','GET')).status,403);
 assert.equal((await fixture({walletRegistry}).request(ownershipPath,{},origin,'POST')).status,405);
});
test('confirmed TON owner sees persisted status on wallet reload, without another signing control',async()=>{
 const body='<p>Для просмотра баланса и входящих переводов подключение не требуется. TON Proof временно отложен; получение средств на самостоятельно проверенный адрес не требует подписи.</p><p role="status">Подключение Tonkeeper временно отложено. Управляйте средствами только в своём кошельке.</p>';
 const assets=new Map([['/account/wallet/',{body,headers:{'cache-control':'no-store'}}]]);
 for(const [rows,confirmed] of [[[{network:'ton',address:OWNER}],true],[[{network:'ton',address:'0:'+'d'.repeat(64)}],false],[[],false]]){
  const f=fixture({assets,walletRegistry:{read:async()=>rows}});
  const r=await f.request('/account/wallet/',{},origin,'GET');
  assert.equal(r.status,200);
  const html=await r.text();
  assert.equal(html.includes('Повторная подпись не требуется'),confirmed);
  assert.equal(html.includes('id="ton-connect"'),!confirmed);
  assert.deepEqual(f.calls,[]);
 }
 const unavailable=fixture({assets,walletRegistry:{read:async()=>{throw Error('unavailable');}}});
 assert.match(await (await unavailable.request('/account/wallet/',{},origin,'GET')).text(),/id="ton-connect"/);
});
