import test from 'node:test';
import assert from 'node:assert/strict';
import {createProductionIdentityBinder} from './production-identity.mjs';
const authIssuer='https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const id='12345678-1234-1234-1234-123456789abc';
const internal='22345678-1234-1234-1234-123456789abc';
const session={user:{id,emailVerified:true,email:'unused@example.invalid'},session:{userId:id}};
test('disabled by default; issuer must be isolated',()=>{
 assert.equal(createProductionIdentityBinder(),undefined);
 assert.throws(()=>createProductionIdentityBinder({enabled:true,authIssuer:'https://other.example/auth',db:{query(){}}}));
});
test('binder uses only verified subject and issuer, not email',async()=>{
 let calls=0;
 const bind=createProductionIdentityBinder({enabled:true,authIssuer,db:{query:async(sql,args)=>{
  calls++;
  assert.equal(sql,'SELECT commercial.bind_verified_production_identity($1,$2) AS user_id');
  assert.deepEqual(args,[authIssuer,id]);
  return {rowCount:1,rows:[{user_id:internal}]};
 }}});
 assert.equal(await bind(session),internal);
 assert.equal(await bind({...session,user:{...session.user,email:'changed@example.invalid'}}),internal);
 for(const bad of [null,{user:session.user}, {...session,user:{...session.user,emailVerified:false}}, {...session,user:{...session.user,banned:true}}, {...session,session:{userId:internal}}, {...session,user:{...session.user,id:'invalid'}}]){
  await assert.rejects(bind(bad),/Unverified/);
 }
 assert.equal(calls,2);
});
test('missing or malformed database result fails closed',async()=>{
 for(const result of [{rowCount:0,rows:[]},{rowCount:1,rows:[{user_id:null}]}]){
  const bind=createProductionIdentityBinder({enabled:true,authIssuer,db:{query:async()=>result}});
  await assert.rejects(bind(session),/Invalid production binding/);
 }
});
