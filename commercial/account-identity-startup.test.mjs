import test from 'node:test';
import assert from 'node:assert/strict';
import {identityConfig,installAccountIdentity,identityFailureCode} from '../server/account-identity-startup.mjs';
import {createNeonAccount} from '../server/neon-account.mjs';
const issuer='https://ep-winter-wind-bgurmbsv.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const url='postgresql://stripe_checkout_worker:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb';
const env={STRIPE_TEST_ACCOUNT_IDENTITY_ENABLED:'true',STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:url};
test('identity provisioning remains off by default and rejects production settings',async()=>{
 assert.equal(await installAccountIdentity({},null,null,null),undefined);
 assert.ok(identityConfig(env,issuer,new URL(url)));
 assert.throws(()=>identityConfig(env,'https://wrong.example/auth',new URL(url)));
 assert.throws(()=>identityConfig(env,issuer,new URL(url.replace('ep-winter-wind-bgurmbsv','ep-ancient-fog-bg5vp81z'))));
 assert.throws(()=>identityConfig({...env,STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:url.replace('stripe_checkout_worker','neondb_owner')},issuer,new URL(url)));
});
test('verified session is bound before reading subscription; failure stays closed',async()=>{
 const origin='https://example.invalid';
 const id='12345678-1234-1234-1234-123456789abc';
 let verified=true, fail=false, calls=[];
 const account=createNeonAccount({origin,assets:new Map(),proxy:async()=>Response.json({user:{id,emailVerified:verified},session:{userId:id}}),
 bindIdentity:async data=>{assert.equal(data.user.id,id);calls.push('bind');if(fail)throw Error('binding failed');},
 loadSubscription:async subject=>{assert.equal(subject,id);calls.push('read');return undefined;}});
 const req=()=>new Request(origin+'/api/account/subscription');
 const res=await account(req());assert.equal(res.status,200);assert.deepEqual(await res.json(),{plan:'free'});assert.deepEqual(calls,['bind','read']);
 calls=[];verified=false;assert.equal((await account(req())).status,403);assert.deepEqual(calls,[]);
 verified=true;fail=true;assert.equal((await account(req())).status,503);assert.deepEqual(calls,['bind']);
});

test('identity startup diagnostics distinguish branch mismatches and never emit credentials',()=>{
 const classify=(fn)=>{try{fn();assert.fail('expected rejection');}catch(error){return identityFailureCode(error);}};
 assert.equal(classify(()=>identityConfig(env,'https://wrong.example/auth',new URL(url))),'auth_issuer_not_sandbox');
 assert.equal(classify(()=>identityConfig(env,issuer,new URL(url.replace('ep-winter-wind-bgurmbsv','ep-ancient-fog-bg5vp81z')))),'account_database_not_sandbox');
 assert.equal(classify(()=>identityConfig({...env,STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:'invalid secret fixture'},issuer,new URL(url))),'checkout_url_invalid');
 assert.equal(classify(()=>identityConfig({...env,STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:url.replace('stripe_checkout_worker','neondb_owner')},issuer,new URL(url))),'checkout_url_invalid');
 assert.equal(identityFailureCode(Object.assign(new Error('private credential fixture'),{code:'28P01'})),'identity_database_auth_failed');
 assert.equal(identityFailureCode(new Error('private credential fixture')),'identity_startup_failed');
 assert.equal(identityFailureCode({code:'auth_issuer_not_sandbox'}),'identity_startup_failed');
});
