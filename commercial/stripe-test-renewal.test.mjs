import {createHmac} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyStripeTestRenewal} from './stripe-test-renewal.mjs';

test('accepts only a verified, bound recurring invoice and handles repeat delivery', async () => {
 const now = 1760000000;
 const secret = 'whsec_fixture';
 const subscription = 'sub_fixture';
 const start = now;
 const end = start + 31 * 86400;
 const invoice = {
  object: 'invoice', id: 'in_fixture', livemode: false, status: 'paid', billing_reason: 'subscription_cycle',
  collection_method: 'charge_automatically', amount_paid: 2900, amount_due: 2900, currency: 'usd',
  parent: {type: 'subscription_details', subscription_details: {subscription}},
  lines: {has_more: false, data: [{period: {start, end}, parent: {
   type: 'subscription_item_details', subscription_item_details: {subscription, proration: false}
  }}]}
 };
 let bound = true;
 let recorded = false;
 let writes = 0;
 const db = {async query(sql, args) {
  if (sql.trimStart().startsWith('SELECT 1 FROM commercial.stripe_test_payment_receipts')) {
   assert.deepEqual(args, [subscription, 2900, 'usd']);
   return {rowCount: Number(bound)};
  }
  if (sql.includes('WITH candidate')) {
   assert.deepEqual(args, ['in_fixture', subscription, 'inpay_fixture', 'pi_fixture', 'evt_fixture', 2900, 'usd', end]);
   if (recorded) return {rowCount: 0};
   recorded = true;
   writes++;
   return {rowCount: 1, rows: [{id: 'neon-subscription'}]};
  }
  assert.match(sql, /FROM commercial.stripe_test_renewals/);
  return {rowCount: Number(recorded)};
 }};
 const fetcher = async () => ({ok: true, json: async () => ({object: 'list', has_more: false, data: [{
  object: 'invoice_payment', id: 'inpay_fixture', invoice: 'in_fixture', status: 'paid', livemode: false,
  amount_paid: 2900, currency: 'usd', payment: {type: 'payment_intent', payment_intent: 'pi_fixture'}
 }]})});
 const run = (object = invoice, overrides = {}) => {
  const body = Buffer.from(JSON.stringify({id: 'evt_fixture', type: 'invoice.paid', livemode: false, data: {object}}));
  const signature = 't=' + now + ',v1=' + createHmac('sha256', secret).update(now + '.').update(body).digest('hex');
  return applyStripeTestRenewal({db, enabled: true, now, secret, secretKey: 'sk_test_fixture', body, signature, fetcher, ...overrides});
 };
 assert.deepEqual(await run(invoice, {enabled: false}), {action: 'disabled'});
 await assert.rejects(run(invoice, {signature: 'invalid'}), /Invalid Stripe webhook/);
 assert.deepEqual(await run({...invoice, billing_reason: 'subscription_create'}), {action: 'unmatched'});
 bound = false;
 assert.deepEqual(await run(), {action: 'unmatched'});
 assert.equal(writes, 0);
 bound = true;
 assert.deepEqual(await run(), {action: 'renewed_test', subscriptionId: 'neon-subscription'});
 assert.deepEqual(await run(), {action: 'duplicate'});
 assert.equal(writes, 1);
});
