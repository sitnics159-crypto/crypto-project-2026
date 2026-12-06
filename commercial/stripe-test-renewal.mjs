import {confirmStripeTestInvoicePayment, verifyStripeTestWebhook} from './stripe-test-checkout.mjs';

export async function applyStripeTestRenewal({db, enabled = false, secretKey, fetcher, ...webhook} = {}) {
 if (enabled !== true) return {action: 'disabled'};

 const event = verifyStripeTestWebhook(webhook);
 const invoice = event.data?.object;
 if (event.type !== 'invoice.paid' || invoice?.object !== 'invoice' || invoice.livemode !== false ||
     invoice.status !== 'paid' || invoice.billing_reason !== 'subscription_cycle' ||
     invoice.collection_method !== 'charge_automatically' || !/^in_[A-Za-z0-9]+$/.test(invoice.id ?? '') ||
     invoice.currency !== 'usd' || !Number.isSafeInteger(invoice.amount_paid) || invoice.amount_paid <= 0 ||
     invoice.amount_paid !== invoice.amount_due) return {action: 'unmatched'};

 const stripeSubscriptionId = invoice.parent?.subscription_details?.subscription;
 const line = invoice.lines?.data?.[0];
 const details = line?.parent?.subscription_item_details;
 const end = line?.period?.end;
 const start = line?.period?.start;
 if (invoice.parent?.type !== 'subscription_details' || !/^sub_[A-Za-z0-9]+$/.test(stripeSubscriptionId ?? '') ||
     invoice.lines?.has_more !== false || invoice.lines.data?.length !== 1 ||
     line.parent?.type !== 'subscription_item_details' || details?.subscription !== stripeSubscriptionId ||
     details.proration !== false || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
     start <= 0 || end <= start || end - start > 32 * 86400) return {action: 'unmatched'};

 const binding = await db.query(`
  SELECT 1 FROM commercial.stripe_test_payment_receipts r
  JOIN commercial.test_activations a ON a.invoice_id = r.invoice_id
  WHERE r.stripe_subscription_id = $1 AND r.amount_cents = $2 AND r.currency = $3
 `, [stripeSubscriptionId, invoice.amount_paid, invoice.currency]);
 if (binding.rowCount !== 1) return {action: 'unmatched'};

 const payment = await confirmStripeTestInvoicePayment({
  secretKey, fetcher, invoiceId: invoice.id, amount: invoice.amount_paid, currency: invoice.currency
 });
 if (!payment) return {action: 'unmatched'};

 const values = [invoice.id, stripeSubscriptionId, payment.stripeInvoicePaymentId, payment.externalPaymentId,
  event.id, invoice.amount_paid, invoice.currency, end];
 const applied = await db.query(`
  WITH candidate AS (
   SELECT s.id FROM commercial.stripe_test_payment_receipts r
   JOIN commercial.test_activations a ON a.invoice_id = r.invoice_id
   JOIN commercial.subscriptions s ON s.id = a.subscription_id
   WHERE r.stripe_subscription_id = $2 AND r.amount_cents = $6 AND r.currency = $7
    AND s.status = 'active' AND NOT EXISTS (
     SELECT 1 FROM commercial.stripe_test_payment_receipts initial
     WHERE initial.stripe_invoice_id = $1 OR initial.payment_intent_id = $4
    )
   FOR UPDATE OF s
  ), saved AS (
   INSERT INTO commercial.stripe_test_renewals
    (stripe_invoice_id,stripe_subscription_id,invoice_payment_id,payment_intent_id,event_id,amount_cents,currency,period_end)
   SELECT $1,$2,$3,$4,$5,$6,$7,to_timestamp($8) FROM candidate
   ON CONFLICT DO NOTHING RETURNING period_end
  )
  UPDATE commercial.subscriptions s SET ends_at = greatest(s.ends_at,saved.period_end)
  FROM candidate, saved WHERE s.id = candidate.id RETURNING s.id
 `, values);
 if (applied.rowCount === 1) return {action: 'renewed_test', subscriptionId: applied.rows[0].id};

 const duplicate = await db.query(`
  SELECT 1 FROM commercial.stripe_test_renewals
  WHERE stripe_invoice_id=$1 AND stripe_subscription_id=$2 AND invoice_payment_id=$3
   AND payment_intent_id=$4 AND amount_cents=$6 AND currency=$7 AND period_end=to_timestamp($8)
   AND NOT EXISTS (SELECT 1 FROM commercial.stripe_test_renewals WHERE event_id=$5 AND stripe_invoice_id<>$1)
 `, values);
 return {action: duplicate.rowCount === 1 ? 'duplicate' : 'reconcile'};
}
