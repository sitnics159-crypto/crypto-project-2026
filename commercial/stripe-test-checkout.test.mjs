import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {activateReservedStripeTestWebhook,confirmReservedStripeTestPayment,createReservedStripeTestCheckout,createStripeTestCheckout,matchStripeTestCheckoutEvent,recordReservedStripeTestPayment,verifyReservedStripeTestWebhook,verifyStripeTestWebhook} from './stripe-test-checkout.mjs';

const invoiceId='00000000-0000-4000-8000-000000000101';
const reservationKey='00000000-0000-4000-8000-000000000102';
const catalog={pro:{priceId:'price_test123',amountCents:2900,currency:'usd'}};
const order={invoiceId,reservationKey,planId:'pro',amountCents:2900,currency:'usd'};

test('test checkout is disabled by default and rejects live credentials',()=>{
 assert.throws(()=>createStripeTestCheckout({secretKey:'sk_test_fixture',catalog,origin:'https://example.com'}));
 assert.throws(()=>createStripeTestCheckout({enabled:true,secretKey:'sk_live_fixture',catalog,origin:'https://example.com'}));
 assert.throws(()=>createStripeTestCheckout({enabled:true,secretKey:'sk_test_fixture',catalog,origin:'http://example.com'}));
});

test('checkout uses the trusted price, stable reservation key and test-only session',async()=>{
 const calls=[];
 const create=createStripeTestCheckout({enabled:true,secretKey:'sk_test_fixture',catalog,origin:'https://example.com',fetcher:async(url,options)=>{
  calls.push({url,options});
  return {ok:true,json:async()=>({id:'cs_test_session1',livemode:false,url:'https://checkout.stripe.com/c/pay/cs_test_session1'})};
 }});
 const result=await create(order);
 assert.deepEqual(result,{id:'cs_test_session1',url:'https://checkout.stripe.com/c/pay/cs_test_session1',livemode:false});
 const sent=calls[0].options;
 assert.equal(sent.body.get('adaptive_pricing[enabled]'),'false');
 assert.equal(calls[0].url,'https://api.stripe.com/v1/checkout/sessions');
 assert.equal(sent.headers['Idempotency-Key'],`checkout-${reservationKey}`);
 assert.equal(new URLSearchParams(sent.body).get('line_items[0][price]'),'price_test123');
 assert.equal(new URLSearchParams(sent.body).get('metadata[invoice_id]'),invoiceId);
 assert.equal(new URLSearchParams(sent.body).get('metadata[reservation_key]'),reservationKey);
 assert.equal(new URLSearchParams(sent.body).get('success_url'),'https://example.com/account?checkout=success');
 assert.equal(sent.body.get('cancel_url'),'https://example.com/account?checkout=cancelled');
 assert.equal(sent.body.get('success_url').includes('session_id'),false);
 await assert.rejects(create({...order,amountCents:1}));
 const wrongHost=createStripeTestCheckout({enabled:true,secretKey:'sk_test_fixture',catalog,origin:'https://example.com',fetcher:async()=>({ok:true,json:async()=>({id:'cs_test_session1',livemode:false,url:'https://checkout.stripe.com.attacker.example/session'})})});
 await assert.rejects(wrongHost(order));
});

test('webhook signature is checked over raw body and rejects stale or live events',async()=>{
 const secret='whsec_testfixture',now=1796238000;
 const event={id:'evt_test1',type:'checkout.session.completed',livemode:false,data:{object:{id:'cs_test_session1',livemode:false,mode:'subscription',payment_status:'paid',client_reference_id:invoiceId,amount_total:2900,currency:'usd',metadata:{invoice_id:invoiceId,reservation_key:reservationKey,plan_id:'pro'}}}};
 const body=Buffer.from(JSON.stringify(event));
 const signature=(raw,t=now)=>`t=${t},v1=${createHmac('sha256',secret).update(String(t)+'.').update(raw).digest('hex')}`;
 assert.deepEqual(verifyStripeTestWebhook({body,signature:signature(body),secret,now}),event);
 assert.throws(()=>verifyStripeTestWebhook({body,signature:signature(body,now-301),secret,now}));
 assert.throws(()=>verifyStripeTestWebhook({body,signature:signature(body),secret,now:now+301}));
 assert.throws(()=>verifyStripeTestWebhook({body,signature:signature(Buffer.from('{}')),secret,now}));
 const liveBody=Buffer.from(JSON.stringify({...event,livemode:true}));
 assert.throws(()=>verifyStripeTestWebhook({body:liveBody,signature:signature(liveBody),secret,now}));
 const boundOrder = {...order, stripeTestSessionId: event.data.object.id};
 assert.equal(matchStripeTestCheckoutEvent(event,boundOrder),true);
 assert.equal(matchStripeTestCheckoutEvent(event,order),false);
 assert.equal(matchStripeTestCheckoutEvent(event,{...boundOrder,stripeTestSessionId:'cs_test_other'}),false);

 let dbCalls = 0;
 const db = {async query(sql, args) {
  dbCalls++;
  assert.match(sql, /a\.stripe_test_session_id = \$1/);
  assert.deepEqual(args, [event.data.object.id]);
  return {rows: [{stripe_test_session_id: event.data.object.id, idempotency_key: reservationKey,
   id: invoiceId, plan_id: order.planId, amount_cents: order.amountCents, currency: order.currency}]};
 }};
 await assert.rejects(verifyReservedStripeTestWebhook({db, body, signature:signature(body,now-301), secret, now}));
 assert.equal(dbCalls, 0);
 assert.deepEqual(await verifyReservedStripeTestWebhook({db, body, signature:signature(body), secret, now}),
  {event, invoiceId, reservationKey});
 assert.equal(await verifyReservedStripeTestWebhook({
  db: {query: async () => ({rows: []})}, body, signature:signature(body), secret, now
 }), null);
 assert.equal(matchStripeTestCheckoutEvent(event,{...boundOrder,amountCents:1}),false);
 assert.equal(matchStripeTestCheckoutEvent(event,{...boundOrder,reservationKey:'00000000-0000-4000-8000-000000000103'}),false);
});

test('reserved Stripe checkout fails closed and recovers the same session after a lost write acknowledgement', async () => {
 const userId = '00000000-0000-4000-8000-000000000104';
 const keys = [invoiceId, userId, reservationKey];
 const request = {invoiceId, userId, reservationKey};
 let providerCalls = 0;
 let storedSession;
 let loseAck = true;
 let providerSession = 'cs_test_session1';
 const db = {
  async query(sql, args) {
   if (sql.includes('SELECT i.plan_id')) {
    assert.match(sql, /i\.user_id = \$2/);
    assert.match(sql, /a\.idempotency_key = \$3/);
    const owned = args.every((value, index) => value === keys[index]);
    return {rows: owned ? [{plan_id: 'pro', amount_cents: 2900, currency: 'USD'}] : []};
   }
   assert.match(sql, /a\.stripe_test_session_id IS NULL OR a\.stripe_test_session_id = \$4/);
   assert.deepEqual(args.slice(0, 3), keys);
   if (storedSession && storedSession !== args[3]) return {rowCount: 0, rows: []};
   storedSession = args[3];
   if (loseAck) {
    loseAck = false;
    throw new Error('lost database acknowledgement');
   }
   return {rowCount: 1, rows: [{stripe_test_session_id: storedSession}]};
  }
 };
 const create = createReservedStripeTestCheckout({
  db, enabled: true, secretKey: 'sk_test_fixture', catalog, origin: 'https://example.com',
  fetcher: async (url, options) => {
   providerCalls++;
   assert.equal(options.headers['Idempotency-Key'], 'checkout-' + reservationKey);
   return {ok: true, json: async () => ({
    id: providerSession, livemode: false, url: 'https://checkout.stripe.com/c/pay/' + providerSession
   })};
  }
 });
 await assert.rejects(create({...request, userId: invoiceId}), /Invalid checkout reservation/);
 assert.equal(providerCalls, 0);
 await assert.rejects(create(request), /lost database acknowledgement/);
 assert.equal(storedSession, 'cs_test_session1');
 assert.equal((await create(request)).id, storedSession);
 providerSession = 'cs_test_session2';
 await assert.rejects(create(request), /could not be recorded/);
 assert.equal(storedSession, 'cs_test_session1');
});

test('resolves exactly one full test-mode Stripe invoice payment for the verified order', async () => {
 const now = 1760000000;
 const secret = 'whsec_fixture';
 const sessionId = 'cs_test_bound123';
 const stripeInvoiceId = 'in_bound123';
 const event = {
  id: 'evt_bound123', livemode: false, type: 'checkout.session.completed',
  data: {object: {
   id: sessionId, invoice: stripeInvoiceId, subscription: 'sub_bound123', livemode: false, mode: 'subscription',
   payment_status: 'paid', client_reference_id: invoiceId,
   metadata: {invoice_id: invoiceId, reservation_key: reservationKey, plan_id: 'pro'},
   amount_total: 2900, currency: 'usd'
  }}
 };
 const body = Buffer.from(JSON.stringify(event));
 const signature = `t=${now},v1=${createHmac('sha256',secret).update(now+'.').update(body).digest('hex')}`;
 let receipt;
 let activationCalls = 0;
 let loseActivationAcknowledgement = true;
 const subscriptionId = '00000000-0000-4000-8000-000000000110';
 const db = {async query(sql, args) {
  if (sql.includes('commercial.activate_stripe_test_receipt')) {
   assert.deepEqual(args, [invoiceId]);
   assert.ok(receipt, 'receipt is recorded before activation');
   activationCalls++;
   if (loseActivationAcknowledgement) {
    loseActivationAcknowledgement = false;
    throw new Error('activation acknowledgement lost');
   }
   return {rowCount: 1, rows: [{subscription_id: subscriptionId}]};
  }
  if (sql.includes('INSERT INTO commercial.stripe_test_payment_receipts')) {
   assert.match(sql, /a\.stripe_test_session_id = \$2/);
   if (receipt) return {rowCount: 0, rows: []};
   receipt = args;
   return {rowCount: 1, rows: [{payment_intent_id: args[4]}]};
  }
  if (sql.includes('FROM commercial.stripe_test_payment_receipts')) {
   return {rowCount: receipt.every((value, i) => i === 5 || value === args[i]) ? 1 : 0};
  }
  if (sql.includes('UPDATE commercial.stripe_test_payment_receipts')) {
   if (receipt[8] !== null || !receipt.slice(0, 8).every((value, i) => value === args[i])) {
    return {rowCount: 0};
   }
   receipt[8] = args[8];
   return {rowCount: 1};
  }
  return {rows: [{
   stripe_test_session_id: sessionId, idempotency_key: reservationKey, id: invoiceId,
   plan_id: 'pro', amount_cents: 2900, currency: 'usd'
  }]};
 }};
 const payment = {
  id: 'inpay_bound123', object: 'invoice_payment', status: 'paid', livemode: false,
  invoice: stripeInvoiceId, amount_paid: 2900, currency: 'usd',
  payment: {type: 'payment_intent', payment_intent: 'pi_bound123'}
 };
 let calls = 0;
 const run = (data, hasMore = false, overrides = {}, verify = confirmReservedStripeTestPayment) => verify({
  db, body, signature, secret, now, secretKey: 'sk_test_fixture',
  fetcher: async (address, request) => {
   calls++;
   const url = new URL(address);
   assert.equal(url.origin + url.pathname, 'https://api.stripe.com/v1/invoice_payments');
   assert.equal(url.searchParams.get('invoice'), stripeInvoiceId);
   assert.equal(url.searchParams.get('status'), 'paid');
   assert.equal(request.method, 'GET');
   assert.equal(request.redirect, 'error');
   return {ok: true, json: async () => ({object: 'list', has_more: hasMore, data})};
  }, ...overrides
 });
 await assert.rejects(run([payment], false, {secretKey: 'sk_live_fixture'}), /disabled/);
 await assert.rejects(run([payment], false, {signature: 'invalid'}), /Invalid Stripe webhook/);
 assert.equal(calls, 0);
 assert.equal((await run([payment])).externalPaymentId, 'pi_bound123');
 for (const other of [
  {...payment, amount_paid: 2899}, {...payment, invoice: 'in_other123'},
  {...payment, currency: 'eur'}, {...payment, livemode: true},
  {...payment, payment: {type: 'payment_record', payment_record: 'payrec_fixture'}}
 ]) assert.equal(await run([other]), null);
 assert.equal(await run([payment, payment]), null);
 assert.equal(await run([payment], true), null);
 assert.deepEqual(await run([payment], false, {}, recordReservedStripeTestPayment),
  {action: 'recorded', externalPaymentId: 'pi_bound123', invoiceId});
 assert.deepEqual(await run([payment], false, {}, recordReservedStripeTestPayment),
  {action: 'duplicate', externalPaymentId: 'pi_bound123', invoiceId});
 assert.deepEqual(await run([{...payment, payment: {type: 'payment_intent', payment_intent: 'pi_conflict'}}],
  false, {}, recordReservedStripeTestPayment), {action: 'reconcile'});
 assert.equal(receipt[4], 'pi_bound123');
 assert.equal(receipt[8], 'sub_bound123');
 receipt[8] = null;
 assert.deepEqual(await run([payment], false, {}, recordReservedStripeTestPayment),
  {action: 'duplicate', externalPaymentId: 'pi_bound123', invoiceId});
 assert.equal(receipt[8], 'sub_bound123');

 const activate = (data, enabled) => run(data, false, {enabled}, activateReservedStripeTestWebhook);
 assert.deepEqual(await activate([payment], false), {action: 'disabled'});
 assert.deepEqual(await activate([], true), {action: 'unmatched'});
 assert.equal(activationCalls, 0);
 await assert.rejects(activate([payment], true), /activation acknowledgement lost/);
 assert.deepEqual(await activate([payment], true),
  {action: 'activated_test', externalPaymentId: 'pi_bound123', subscriptionId});
 assert.equal(activationCalls, 2);
 assert.deepEqual(await activate([{...payment, payment: {type: 'payment_intent', payment_intent: 'pi_conflict'}}], true),
  {action: 'reconcile'});
 assert.equal(activationCalls, 2);
});
