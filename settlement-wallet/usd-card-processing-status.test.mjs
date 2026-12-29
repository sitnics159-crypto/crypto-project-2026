import test from 'node:test';
import assert from 'node:assert/strict';
import { usdCardProcessingStatus } from './usd-card-processing-status.mjs';
import { checkUsdCardAction, bindUsdCardControls } from './personal-usd-card-ui.mjs';

test('card status is explicitly unavailable and contains no invented bank details', () => {
  const result = usdCardProcessingStatus();
  assert.equal(result.providerAuthorized, false);
  assert.equal(result.paymentExecutionEnabled, false);
  assert.deepEqual(result.bankDetails, { status: 'not_provided' });
  assert.equal(result.cardFunding.status, 'not_authorized');
  assert.equal(result.cardPayout.status, 'not_authorized');
});
test('all three controls query only the owner-scoped read-only API', async () => {
  const expected = [
    ['usd-bank-details-check', /не предоставлены/],
    ['usd-card-deposit-check', /Средства не списаны/],
    ['usd-card-payout-check', /Перевод не создан/]
  ];
  for (const [id, message] of expected) {
    const result = await checkUsdCardAction(id, async (url, options) => {
      assert.equal(url, '/api/account/wallet/personal-usd');
      assert.equal(options.method, 'GET');
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.body, undefined);
      return Response.json({ currency: 'USD', cardProcessing: usdCardProcessingStatus() });
    });
    assert.match(result, message);
  }
});
test('expired login and bad response never indicate payment success', async () => {
  assert.match(await checkUsdCardAction('usd-card-deposit-check', async () => new Response('', { status: 401 })), /Войдите/);
  assert.match(await checkUsdCardAction('usd-card-payout-check', async () => Response.json({ currency: 'USD', cardProcessing: {paymentExecutionEnabled:true} })), /не подтверждена/);
  assert.match(await checkUsdCardAction('usd-card-payout-check', async () => { throw Error('offline'); }), /Не удалось связаться/);
  await assert.rejects(checkUsdCardAction('__proto__', async () => { throw Error('unexpected'); }), /Unknown USD action/);
});

test('hanging API stops waiting and aborts the request', async () => {
  let signal;
  const result = await checkUsdCardAction('usd-card-deposit-check', async (_url, options) => {
    signal = options.signal;
    return new Promise(() => {});
  }, 10);
  assert.match(result, /не ответил вовремя/);
  assert.equal(signal.aborted, true);
});
test('hanging JSON body also stops waiting', async () => {
  const result = await checkUsdCardAction('usd-bank-details-check', async () => ({
    ok: true, json: () => new Promise(() => {})
  }), 10);
  assert.match(result, /не ответил вовремя/);
});
test('three actual click handlers restore controls after an unavailable API', async () => {
  const ids = ['usd-bank-details-check', 'usd-card-deposit-check', 'usd-card-payout-check'];
  const status = { textContent: '' };
  const buttons = ids.map(id => ({ id, disabled: false, addEventListener(event, cb) {
    assert.equal(event, 'click'); this.click = cb;
  }}));
  const doc = { getElementById: id => id === 'usd-card-finance-status' ? status : buttons.find(b => b.id === id) };
  bindUsdCardControls(doc, id => checkUsdCardAction(id, async () => new Promise(() => {}), 10));
  for (const button of buttons) {
    const pending = button.click();
    assert.ok(buttons.every(b => b.disabled));
    await pending;
    assert.match(status.textContent, /не ответил вовремя/);
    assert.ok(buttons.every(b => !b.disabled));
  }
});

import { renderPersonalWalletPage } from './page.mjs';

test('Wallet2027 restores visible card details without accepting card data', () => {
  const html = renderPersonalWalletPage(null, false, '', [], null, { hideTon: true });
  const fieldset = html.match(/<fieldset disabled aria-describedby="usd-card-entry-note"[^>]*>([\s\S]*?)<\/fieldset>/);
  assert.ok(fieldset);
  for (const field of ['number', 'month', 'year', 'cvv']) {
    const input = fieldset[1].match(new RegExp('<input id="usd-card-' + field + '-preview"[^>]*>'));
    assert.ok(input, field);
    assert.match(input[0], /\bdisabled\b/);
    assert.doesNotMatch(input[0], /\bname=|\bvalue=/);
  }
  assert.doesNotMatch(fieldset[1], /<form\b/);
  assert.match(html, /<button type="button" id="usd-qr-deposit">/);
  assert.match(html, /<button type="button" id="usd-card-deposit">/);
  assert.match(html, /id="usd-card-deposit-check"/);
  assert.match(html, /id="usd-card-payout-check"/);
});

import { requestUsdFunding } from './personal-usd-card-ui.mjs';
import { createUsdFundingCheckout } from './personal-usd-funding.mjs';

const requestId = '12345678-1234-4321-8123-123456789abc';
const validSession = () => ({
  environment: 'production', ownerId: 'owner', currency: 'USD', amountMinor: 1000,
  status: 'awaiting_customer', checkoutUrl: 'https://checkout.example/session/fixture',
  expiresAt: new Date(Date.now()+60000).toISOString()
});
const validAdapter = overrides => ({
  authorization: 'production', checkoutOrigin: 'https://checkout.example',
  createHostedCheckout: async () => validSession(), ...overrides
});

test('funding adapter stays absent without production approval', () => {
  assert.equal(createUsdFundingCheckout(), null);
  assert.equal(createUsdFundingCheckout(validAdapter({authorization:'test'})), null);
  assert.throws(() => createUsdFundingCheckout(validAdapter({checkoutOrigin:'http://checkout.example'})));
});
test('hosted checkout requires USD 10, owner binding, live status, exact secure origin and expiry', async () => {
  let calls=0;
  const checkout=createUsdFundingCheckout(validAdapter({createHostedCheckout:async input=>{
    calls++;
    assert.deepEqual(input,{ownerId:'owner',requestId,currency:'USD',amountMinor:1000,signal:undefined});
    return validSession();
  }}));
  const result=await checkout.prepare({ownerId:'owner',requestId});
  assert.equal(calls,1);
  assert.equal(result.checkoutUrl,'https://checkout.example/session/fixture');
  assert.equal(result.paymentConfirmed,false);
  assert.equal(result.fundsCredited,false);
  const credentialUrl = new URL('https://checkout.example/session');
  credentialUrl.username = 'fixture-user'; credentialUrl.password = 'fixture-password';
  for(const change of [
    {ownerId:'different'}, {currency:'EUR'}, {amountMinor:1}, {environment:'test'},
    {status:'paid'}, {checkoutUrl:'https://checkout.example.evil.test/payment'},
    {checkoutUrl:credentialUrl.href}, {expiresAt:'2020-01-01'}
  ]){
    const bad=createUsdFundingCheckout(validAdapter({createHostedCheckout:async()=>({...validSession(),...change})}));
    await assert.rejects(bad.prepare({ownerId:'owner',requestId}),/Invalid hosted checkout/);
  }
});
test('browser posts request ID only; no checkout or payment is shown when processor is unavailable',async()=>{
  const result=await requestUsdFunding(requestId,async (url,opts)=>{
    assert.equal(url,'/api/account/wallet/personal-usd/funding-session');
    assert.equal(opts.method,'POST');
    assert.equal(opts.credentials,'same-origin');
    assert.deepEqual(JSON.parse(opts.body),{requestId});
    return Response.json({error:'provider_not_authorized'},{status:503});
  });
  assert.match(result.message,/не авторизовано/);
  assert.equal(result.checkoutUrl,undefined);
  const ready={...validSession(),paymentConfirmed:false,fundsCredited:false};
  assert.equal((await requestUsdFunding(requestId,async()=>Response.json(ready))).checkoutUrl,ready.checkoutUrl);
  for(const change of [{checkoutUrl:'http://checkout.example/session'},{paymentConfirmed:true},{currency:'USDT'},{amountMinor:100}]){
    const bad=await requestUsdFunding(requestId,async()=>Response.json({...ready,...change}));
    assert.equal(bad.checkoutUrl,undefined);
  }
});
test('QR and card buttons share confirmed checkout session, not card data or balances',async()=>{
  const ids=['usd-qr-deposit','usd-card-deposit'];
  const buttons=ids.map(id=>({id,disabled:false,addEventListener(_event,cb){this.click=cb;}}));
  const status={textContent:''};
  const canvas={hidden:true};
  const link={hidden:true,addEventListener(){},removeAttribute(){delete this.href;}};
  const byId={'usd-card-finance-status':status,'usd-qr-canvas':canvas,'usd-funding-checkout-link':link};
  const doc={getElementById:id=>byId[id]??buttons.find(button=>button.id===id)};
  let calls=0, qr=0, opened=0;
  let allowed=false;
  const url=validSession().checkoutUrl;
  bindUsdCardControls(doc,undefined,{
    requestFunding:async id=>{
      calls++; assert.equal(id,requestId);
      return allowed?{checkoutUrl:url,expiresAt:Date.now()+60000}:{message:'provider unavailable'};
    },
    makeRequestId:()=>requestId,
    drawQr:async(target,value)=>{qr++;assert.equal(target,canvas);assert.equal(value,url);},
    openCheckout:value=>{opened++;assert.equal(value,url);}
  });
  await buttons[0].click();
  assert.equal(calls,1);
  assert.equal(qr,0);
  assert.equal(opened,0);
  assert.equal(canvas.hidden,true);
  assert.equal(link.hidden,true);
  assert.ok(buttons.every(b=>!b.disabled));
  allowed=true;
  await buttons[0].click();
  assert.equal(qr,1);
  assert.equal(canvas.hidden,false);
  assert.equal(link.href,url);
  await buttons[1].click();
  assert.equal(opened,1);
  assert.equal(calls,2);
  assert.match(status.textContent,/ещё не подтверждены/);
});
