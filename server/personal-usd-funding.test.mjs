import test from 'node:test';
import assert from 'node:assert/strict';
import { createNeonAccount } from './neon-account.mjs';
import { createUsdFundingCheckout } from '../settlement-wallet/personal-usd-funding.mjs';

const origin='https://account.example';
const path='/api/account/wallet/personal-usd/funding-session';
const requestId='12345678-1234-4321-8123-123456789abc';
const user={id:'owner',email:'owner@example.com',emailVerified:true};
function fixture(overrides={}) {
  return createNeonAccount({origin,identityOnly:true,googleEnabled:true,financeOwnerEmail:user.email,
    assets:new Map(),proxy:async()=>Response.json({user,session:{userId:user.id}}),
    ...overrides});
}
function post(handler,{headers={},body={requestId},suffix=''}={}) {
  return handler(new Request(origin+path+suffix,{method:'POST',
    headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)}));
}
test('production without processor returns 503, not a fake payment or checkout',async()=>{
  const handler=fixture();
  const response=await post(handler);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:'provider_not_authorized'});
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal((await handler(new Request(origin+path))).status,405);
  assert.equal((await post(handler,{headers:{origin:'https://evil.example'}})).status,403);
  assert.equal((await post(handler,{suffix:'?utm_source=chatgpt'})).status,404);
  assert.equal((await post(handler,{body:{requestId,cardNumber:'fixture'}})).status,400);
  assert.equal((await post(handler,{headers:{authorization:'Bearer fixture'}})).status,403);
  const anonymous=fixture({proxy:async()=>Response.json(null)});
  assert.equal((await post(anonymous)).status,401);
  const stranger=fixture({proxy:async()=>Response.json({user:{...user,email:'other@example.com'},session:{userId:user.id}})});
  assert.equal((await post(stranger)).status,403);
  const commercial=fixture({identityOnly:false});
  assert.equal((await post(commercial)).status,404);
});
test('authorized checkout requires saved owner proof and never credits funds',async()=>{
  let calls=0;
  const personalUsdFundingCheckout=createUsdFundingCheckout({
    authorization:'production',checkoutOrigin:'https://checkout.example',
    createHostedCheckout:async input=>{
      calls++;assert.equal(input.ownerId,user.id);assert.equal(input.amountMinor,1000);
      return {environment:'production',ownerId:user.id,currency:'USD',amountMinor:1000,status:'awaiting_customer',
        checkoutUrl:'https://checkout.example/session/fixture',expiresAt:new Date(Date.now()+60000).toISOString()};
    }
  });
  const denied=await post(fixture({personalUsdFundingCheckout,personalFiatOwnerService:{restore:async()=>false}}));
  assert.equal(denied.status,403);
  assert.equal(calls,0);
  const response=await post(fixture({personalUsdFundingCheckout,personalFiatOwnerService:{restore:async()=>true}}));
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.paymentConfirmed,false);
  assert.equal(data.fundsCredited,false);
  assert.equal(data.currency,'USD');
  assert.equal(calls,1);
});

test('Independent USD QR request requires owner proof', async () => {
    const url = origin + '/api/account/wallet/personal-usd/qr-request';

    const send = handler => handler(new Request(url, {
        method: 'POST',
        headers: {
            origin,
            'content-type': 'application/json'
        },
        body: JSON.stringify({requestId})
    }));

    const denied = await send(fixture({
        personalFiatOwnerService: {
            restore: async () => false
        }
    }));

    assert.equal(denied.status, 403);

    const accepted = await send(fixture({
        personalFiatOwnerService: {
            restore: async () => true
        }
    }));

    assert.equal(accepted.status, 200);

    const result = await accepted.json();

    assert.equal(result.currency, 'USD');
    assert.equal(result.amountMinor, 1000);
    assert.equal(result.paymentConfirmed, false);
    assert.equal(result.fundsCredited, false);
    assert.equal(result.status, 'awaiting_settlement_channel');
});

import { personalAccountPath } from './personal-wallet-account.mjs';

test('Independent USD QR route is explicitly allowed', () => {
    assert.equal(personalAccountPath(
        '/api/account/wallet/personal-usd/qr-request'
    ), true);

    assert.equal(personalAccountPath(
        '/api/account/wallet/personal-usd/unknown'
    ), false);
});
