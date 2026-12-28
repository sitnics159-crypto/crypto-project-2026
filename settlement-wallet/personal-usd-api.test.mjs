import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createPersonalUsdApi,createPersonalUsdKeyAuthorizer} from './personal-usd-api.mjs';
const env={PERSONAL_KRAKEN_USD_READONLY:'true', PERSONAL_KRAKEN_USD_API_KEY:'fixture-key', PERSONAL_KRAKEN_USD_API_SECRET:Buffer.from('fixture-secret').toString('base64')};
const ok=result=>({status:200,json:async()=>({error:[],result})});
const never=async()=>{assert.fail('unexpected provider request');};
test('disabled by default, no fabricated zero or total', async()=>{
  const api=createPersonalUsdApi({env:{},fetchImpl:never});
  const data=await api.read();
  assert.equal(data.total,null);
  assert.equal(data.paymentsEnabled,false);
  assert.equal(data.transfersEnabled,false);
  assert.deepEqual(data.providers.map(p=>[p.provider,p.status,p.amount]),[
    ['kraken','awaiting_provider_access',null],['volet','awaiting_scoped_credentials',null]]);
});
test('missing credentials fail closed',async()=>{
  const result=await createPersonalUsdApi({env:{PERSONAL_KRAKEN_USD_READONLY:'true'},fetchImpl:never}).read();
  assert.equal(result.providers[0].status,'configuration_invalid');
  assert.equal(result.providers[0].amount,null);
});
test('authorized fiat only, single-flight and short cache, no secrets or aggregation',async()=>{
  let calls=0, clock=1700000000000;
  const api=createPersonalUsdApi({env,now:()=>clock,fetchImpl:async url=>{
    calls++;
    return url.endsWith('GetApiKeyInfo')?ok({permissions:['query-funds']}):ok({ZUSD:'0.0000',USDC:'99',BTC:'88'});
  }});
  const [a,b]=await Promise.all([api.read(),api.read()]);
  assert.deepEqual(a,b);
  assert.equal(calls,2);
  assert.equal(a.providers[0].status,'authenticated_observation');
  assert.equal(a.providers[0].amount,'0.0000');
  assert.equal(a.providers[0].contributesToBalance,false);
  assert.equal(a.providers[0].providerVerified,false);
  assert.equal(a.total,null);
  assert.doesNotMatch(JSON.stringify(a),/fixture-key|fixture-secret|USDC|BTC/);
  a.providers[0].amount='999';
  assert.equal((await api.read()).providers[0].amount,'0.0000');
  clock+=30001;
  await api.read(); assert.equal(calls,4);
});
test('extra permissions rejected before balance request, errors redacted',async()=>{
  let calls=0;
  const api=createPersonalUsdApi({env,fetchImpl:async()=>{calls++;return ok({permissions:['query-funds','withdraw-funds']});}});
  const result=await api.read();
  assert.equal(calls,1);
  assert.equal(result.providers[0].status,'unavailable');
  assert.equal(result.providers[0].amount,null);
  assert.doesNotMatch(JSON.stringify(result),/withdraw-funds/);
});
test('expired success never substituted for failed subsequent read',async()=>{
  let clock=1700000000000, fail=false;
  const api=createPersonalUsdApi({env,now:()=>clock,fetchImpl:async url=>{
    if(fail)throw Error('sensitive fixture');
    return url.endsWith('GetApiKeyInfo')?ok({permissions:['query-funds']}):ok({ZUSD:'125.00'});
  }});
  assert.equal((await api.read()).providers[0].amount,'125.00');
  clock+=30001; fail=true;
  const result=await api.read();
  assert.equal(result.providers[0].amount,null);
  assert.equal(result.providers[0].status,'unavailable');
  assert.doesNotMatch(JSON.stringify(result),/sensitive fixture/);
});

test('own USD key authenticates only the configured opaque subject, fails closed',()=>{
 const key=randomBytes(32).toString('hex');
 const env={PERSONAL_USD_API_KEY_ENABLED:'true',PERSONAL_USD_API_KEY_SHA256:createHash('sha256').update(key).digest('hex'),PERSONAL_USD_API_OWNER_SUBJECT:'fixture-subject'};
 const api=createPersonalUsdKeyAuthorizer(env);
 assert.equal(api.authenticate('Bearer '+key),'fixture-subject');
 for(const input of [key,'Bearer '+randomBytes(32).toString('hex'),'Bearer '+env.PERSONAL_USD_API_KEY_SHA256,'Bearer '+key+' extra',null])assert.equal(api.authenticate(input),null);
 for(const patch of [{PERSONAL_USD_API_KEY_ENABLED:'false'},{PERSONAL_USD_API_KEY_SHA256:'invalid'},{PERSONAL_USD_API_OWNER_SUBJECT:''}])assert.equal(createPersonalUsdKeyAuthorizer({...env,...patch}),null);
});
