import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountReadiness} from '../server/account-readiness.mjs';
const env=Object.fromEntries(['COMMERCIAL_NEON_ACCOUNT','STRIPE_TEST_ACCOUNT_IDENTITY_ENABLED','STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED','STRIPE_TEST_CHECKOUT_WEBHOOK_ENABLED','STRIPE_TEST_CHECKOUT_VERIFIED'].map(k=>[k,'true']));
for(const k of ['COMMERCIAL_ACCOUNT_ORIGIN','NEON_AUTH_BASE_URL','NEON_AUTH_COOKIE_SECRET','COMMERCIAL_ACCOUNT_DATABASE_URL','STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL','STRIPE_TEST_PRO_PRICE_ID','STRIPE_TEST_CHECKOUT_WEBHOOK_SECRET','STRIPE_TEST_ACTIVATION_DATABASE_URL','STRIPE_TEST_SECRET_KEY'])env[k]='fixture-private-value';
const ready={webhookReady:true,identityReady:true,checkoutReady:true};
test('only reports ready when configuration and installed dependencies are ready',()=>{
 assert.deepEqual(accountReadiness(env,ready),{event:'sandbox_account_readiness',mode:'sandbox',action:'ready',codes:[]});
 for(const key of Object.keys(env)){const changed={...env};delete changed[key];assert.equal(accountReadiness(changed,ready).action,'blocked');}
 for(const key of Object.keys(ready))assert.equal(accountReadiness(env,{...ready,[key]:false}).action,'blocked');
});
test('diagnostics never disclose environment values',()=>{
 const report=accountReadiness({...env,STRIPE_TEST_CHECKOUT_VERIFIED:'fixture-private-value'},{});
 assert.equal(report.action,'blocked');
 assert.ok(report.codes.includes('gate_stripe_test_checkout_verified'));
 assert.doesNotMatch(JSON.stringify(report),/fixture-private-value/);
});
