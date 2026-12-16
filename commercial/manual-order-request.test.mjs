import test from 'node:test';
import assert from 'node:assert/strict';
import { createManualOrderService } from '../server/manual-orders.mjs';
import { createNeonAccount } from '../server/neon-account.mjs';

const origin = 'https://crypto-project-2026.onrender.com';
const id = '12345678-1234-1234-1234-123456789abc';
const prices = { basic:900, pro:2900, business:9900 };

test('manual order uses server price and bound identity, without payment', async () => {
  const calls = [];
  const service = createManualOrderService({query:async (sql, args) => {
    calls.push({sql,args});
    return {rows:[{id,plan_id:args[2],amount_cents:prices[args[2]]}]};
  }}, 'test-issuer');
  for (const [plan, amountCents] of Object.entries(prices)) {
    assert.deepEqual(await service('test-subject',plan),
      {id,plan,amountCents,currency:'USD',status:'awaiting_payment_instructions'});
  }
  for (const plan of ['invalid','__proto__']) await assert.rejects(service('test-subject',plan));
  await assert.rejects(service(null,'pro'));
  assert.equal(calls.length,3);
  assert.deepEqual(calls[1].args,['test-issuer','test-subject','pro']);
  assert.match(calls[1].sql,/request_manual_order\(\$1,\$2,\$3\)/);
});

test('invalid database price or outage fails closed', async () => {
  const invalid = createManualOrderService({query:async()=>({rows:[{id,plan_id:'pro',amount_cents:1}]})},'issuer');
  await assert.rejects(invalid('subject','pro'));
  const unavailable = createManualOrderService({query:async()=>{throw new Error('offline');}},'issuer');
  await assert.rejects(unavailable('subject','pro'));
});

test('manual order endpoint requires verified same-origin commercial session', async () => {
  let calls=0;
  const user={id:'subject',emailVerified:true};
  const make=(options={})=>createNeonAccount({
    origin,assets:new Map(),googleEnabled:true,
    proxy:async()=>Response.json({session:{userId:user.id},user}),
    requestManualOrder:async(subject,plan)=>{
      calls++;
      assert.equal(subject,'subject');
      return {id,plan,amountCents:prices[plan],currency:'USD',status:'awaiting_payment_instructions'};
    },...options
  });
  const request=(body={plan:'pro'},source=origin)=>new Request(origin+'/api/account/manual-order',{
    method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(body)
  });
  assert.equal((await make({identityOnly:true})(request())).status,404);
  assert.equal((await make({requestManualOrder:null})(request())).status,404);
  assert.equal((await make()(request({plan:'pro'},'https://example.net'))).status,403);
  assert.equal((await make({proxy:async()=>Response.json(null,{status:401})})(request())).status,401);
  assert.equal((await make()(request({plan:'pro',amountCents:1}))).status,400);
  assert.equal((await make()(request({plan:'invalid'}))).status,400);
  user.emailVerified=false;
  assert.equal((await make()(request())).status,403);
  user.emailVerified=true; user.banned=true;
  assert.equal((await make()(request())).status,403);
  user.banned=false;
  assert.equal(calls,0);
  const response=await make()(request());
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{id,plan:'pro',amountCents:2900,currency:'USD',status:'awaiting_payment_instructions'});
  assert.equal(calls,1);
});
