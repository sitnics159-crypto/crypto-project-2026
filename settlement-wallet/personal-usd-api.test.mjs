import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createPersonalUsdApi,createPersonalUsdKeyAuthorizer} from './personal-usd-api.mjs';
test('own USD API makes no external calls, even with previously configured providers', async()=>{
  let calls=0;
  const api=createPersonalUsdApi({env:{
    PERSONAL_KRAKEN_USD_READONLY:'true',PERSONAL_KRAKEN_USD_API_KEY:'fixture-key',
    PERSONAL_KRAKEN_USD_API_SECRET:'fixture-secret',PERSONAL_VOLET_USD_READONLY:'true'
  },fetchImpl:async()=>{calls++;throw Error('unexpected provider request');}});
  const result=await api.read();
  assert.deepEqual(result,{wallet:'CryptoS Wallet2027',currency:'USD',mode:'read_only',
    paymentsEnabled:false,transfersEnabled:false,total:null,providers:[]});
  assert.equal(calls,0);
  assert.doesNotMatch(JSON.stringify(result),/fixture-key|fixture-secret/);
  result.providers.push({provider:'unexpected'});
  assert.deepEqual((await api.read()).providers,[]);
});

test('own USD key authenticates only the configured opaque subject, fails closed',()=>{
 const key=randomBytes(32).toString('hex');
 const env={PERSONAL_USD_API_KEY_ENABLED:'true',PERSONAL_USD_API_KEY_SHA256:createHash('sha256').update(key).digest('hex'),PERSONAL_USD_API_OWNER_SUBJECT:'fixture-subject'};
 const api=createPersonalUsdKeyAuthorizer(env);
 assert.equal(api.authenticate('Bearer '+key),'fixture-subject');
 for(const input of [key,'Bearer '+randomBytes(32).toString('hex'),'Bearer '+env.PERSONAL_USD_API_KEY_SHA256,'Bearer '+key+' extra',null])assert.equal(api.authenticate(input),null);
 for(const patch of [{PERSONAL_USD_API_KEY_ENABLED:'false'},{PERSONAL_USD_API_KEY_SHA256:'invalid'},{PERSONAL_USD_API_OWNER_SUBJECT:''}])assert.equal(createPersonalUsdKeyAuthorizer({...env,...patch}),null);
});
