import {createHmac,timingSafeEqual} from 'node:crypto';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const currency=value=>typeof value==='string'&&/^[a-z]{3}$/.test(value);

function validateOrigin(value){
 let parsed;
 try{parsed=new URL(value);}catch{throw new Error('Invalid checkout origin');}
 if(parsed.protocol!=='https:'||parsed.origin!==value||parsed.username||parsed.password)throw new Error('Invalid checkout origin');
 return parsed.origin;
}

// Explicitly test-mode only. The catalog and amount come from trusted server data.
export function createStripeTestCheckout({enabled=false,secretKey,catalog,origin,fetcher=fetch}={}){
 if(enabled!==true||typeof secretKey!=='string'||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey))throw new Error('Stripe test checkout disabled');
 const base=validateOrigin(origin);
 if(!catalog||typeof catalog!=='object'||Array.isArray(catalog))throw new Error('Invalid checkout catalog');
 for(const [plan,entry] of Object.entries(catalog)){
  if(!/^[a-z][a-z0-9_-]{0,31}$/.test(plan)||!entry||!/^price_[A-Za-z0-9]+$/.test(entry.priceId)||!Number.isSafeInteger(entry.amountCents)||entry.amountCents<=0||!currency(entry.currency))throw new Error('Invalid checkout catalog');
 }
 return async function createCheckout({invoiceId,planId,reservationKey,amountCents,currency:invoiceCurrency,sessionExpiresAt}={}){
  const entry=catalog[planId];
  if(!uuid(invoiceId)||!uuid(reservationKey)||!entry||amountCents!==entry.amountCents||invoiceCurrency!==entry.currency)throw new Error('Invalid checkout order');
  const form=new URLSearchParams({
   mode:'subscription',
   'adaptive_pricing[enabled]':'false',
   'line_items[0][price]':entry.priceId,
   'line_items[0][quantity]':'1',
   client_reference_id:invoiceId,
   'metadata[invoice_id]':invoiceId,
   'metadata[reservation_key]':reservationKey,
   'metadata[plan_id]':planId,
   'subscription_data[metadata][invoice_id]':invoiceId,
   'subscription_data[metadata][plan_id]':planId,
   success_url:`${base}/account?checkout=success`,
   cancel_url:`${base}/account?checkout=cancelled`
  });
  if(sessionExpiresAt!==undefined){
   if(!Number.isSafeInteger(sessionExpiresAt)||sessionExpiresAt<=Math.floor(Date.now()/1000))throw Error('Expired Stripe checkout reservation');
   form.set('expires_at',String(sessionExpiresAt));
   form.set('payment_method_types[0]','card');
  }
  let response;
  try{
   response=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${secretKey}`,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':`checkout-${reservationKey}`},body:form,signal:AbortSignal.timeout(10000)});
  }catch{throw new Error('Stripe checkout unavailable');}
  if(!response?.ok)throw new Error('Stripe checkout unavailable');
  let session;
  try{session=await response.json();}catch{throw new Error('Stripe checkout unavailable');}
  let checkoutUrl;
  try{checkoutUrl=new URL(session?.url);}catch{throw new Error('Invalid Stripe checkout response');}
  if(session.livemode!==false||typeof session.id!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(session.id)||checkoutUrl.origin!=='https://checkout.stripe.com'||checkoutUrl.username||checkoutUrl.password)throw new Error('Invalid Stripe checkout response');
  if(sessionExpiresAt!==undefined&&(session.expires_at!==sessionExpiresAt||session.status!=='open'||session.payment_status!=='unpaid'))throw Error('Stripe session requires reconciliation');
  return {id:session.id,url:checkoutUrl.href,livemode:false};
 };
}


/**
 * Starts checkout for a previously reserved Stripe order and returns its URL
 * only after the test session ID has been recorded on that reservation.
 */
export function createReservedStripeTestCheckout({db, ...options} = {}) {
 const createCheckout = createStripeTestCheckout(options);
 if (typeof db?.query !== 'function') throw new Error('Invalid checkout database');

 return async function startCheckout({userId, invoiceId, reservationKey} = {}) {
  if (!uuid(userId) || !uuid(invoiceId) || !uuid(reservationKey)) {
   throw new Error('Invalid checkout reservation');
  }
  const keys = [invoiceId, userId, reservationKey];
  const {rows: [order]} = await db.query(`
   SELECT i.plan_id, i.amount_cents, i.currency
   FROM commercial.checkout_attempts AS a
   JOIN commercial.invoices AS i ON i.id = a.invoice_id
   WHERE a.invoice_id = $1 AND i.user_id = $2 AND a.idempotency_key = $3
     AND a.provider = 'stripe' AND a.status IN ('created', 'pending')
     AND i.status = 'pending' AND i.expires_at > clock_timestamp()
  `, keys);
  if (!order) throw new Error('Invalid checkout reservation');

  const session = await createCheckout({
   invoiceId, reservationKey, planId: order.plan_id,
   amountCents: order.amount_cents, currency: order.currency.toLowerCase()
  });

  // Stripe's idempotency key is the reservation key. A retry can record the
  // same session after a lost database acknowledgement, but cannot replace it.
  const result = await db.query(`
   UPDATE commercial.checkout_attempts AS a
   SET stripe_test_session_id = $4
   FROM commercial.invoices AS i
   WHERE i.id = a.invoice_id AND a.invoice_id = $1 AND i.user_id = $2
     AND a.idempotency_key = $3 AND a.provider = 'stripe'
     AND a.status IN ('created', 'pending') AND i.status = 'pending'
     AND i.expires_at > clock_timestamp()
     AND (a.stripe_test_session_id IS NULL OR a.stripe_test_session_id = $4)
   RETURNING a.stripe_test_session_id
  `, [...keys, session.id]);
  if (result.rowCount !== 1 || result.rows[0]?.stripe_test_session_id !== session.id) {
   throw new Error('Stripe checkout session could not be recorded');
  }
  return session;
 };
}

// Verify Stripe's signature over the untouched raw body before parsing or fulfilling.
export function verifyStripeTestWebhook({body,signature,secret,now=Math.floor(Date.now()/1000)}={}){
 if(!Buffer.isBuffer(body)||body.length===0||body.length>262144||typeof secret!=='string'||!/^whsec_[A-Za-z0-9]+$/.test(secret)||!Number.isSafeInteger(now))throw new Error('Invalid Stripe webhook');
 if(typeof signature!=='string'||signature.length>4096)throw new Error('Invalid Stripe webhook');
 const parts=signature.split(',').map(part=>part.split('='));
 const timestamps=parts.filter(([key])=>key==='t');
 if(timestamps.length!==1||!/^\d{1,12}$/.test(timestamps[0][1]))throw new Error('Invalid Stripe webhook');
 const timestamp=Number(timestamps[0][1]);
 if(Math.abs(now-timestamp)>300)throw new Error('Expired Stripe webhook');
 const expected=createHmac('sha256',secret).update(timestamps[0][1]+'.').update(body).digest();
 const valid=parts.some(([key,value])=>{
  if(key!=='v1'||typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))return false;
  return timingSafeEqual(expected,Buffer.from(value,'hex'));
 });
 if(!valid)throw new Error('Invalid Stripe webhook');
 let event;
 try{event=JSON.parse(body.toString('utf8'));}catch{throw new Error('Invalid Stripe webhook');}
 if(event?.livemode!==false||typeof event.id!=='string'||!/^evt_[A-Za-z0-9]+$/.test(event.id))throw new Error('Unexpected Stripe event mode');
 return event;
}

// This validates provider evidence against the already reserved server-side order.
// It does not write the ledger or activate a subscription.
export function matchStripeTestCheckoutEvent(event,order){
 const session=event?.data?.object;
 if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event?.type)||event?.livemode!==false||session?.livemode!==false||session?.mode!=='subscription'||session?.payment_status!=='paid')return false;
 return typeof event.id==='string'&&/^evt_[A-Za-z0-9]+$/.test(event.id)
  &&typeof session.id==='string'&&/^cs_test_[A-Za-z0-9]+$/.test(session.id)
  &&uuid(order?.invoiceId)&&uuid(order?.reservationKey)
  &&session.id===order.stripeTestSessionId
  &&session.client_reference_id===order.invoiceId
  &&session.metadata?.invoice_id===order.invoiceId
  &&session.metadata?.reservation_key===order.reservationKey
  &&session.metadata?.plan_id===order.planId
  &&session.amount_total===order.amountCents
  &&session.currency===order.currency;
}

/** Verify a test webhook against the persisted order without changing its state. */
export async function verifyReservedStripeTestWebhook({db, ...options} = {}) {
 const event = verifyStripeTestWebhook(options);
 const sessionId = event.data?.object?.id;
 if (typeof sessionId !== 'string' || !/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) return null;

 const {rows: [stored]} = await db.query(`
  SELECT a.stripe_test_session_id, a.idempotency_key, i.id,
         i.plan_id, i.amount_cents, lower(i.currency) AS currency
  FROM commercial.checkout_attempts AS a
  JOIN commercial.invoices AS i ON i.id = a.invoice_id
  WHERE a.provider = 'stripe' AND a.stripe_test_session_id = $1
 `, [sessionId]);
 if (!stored || !matchStripeTestCheckoutEvent(event, {
  stripeTestSessionId: stored.stripe_test_session_id,
  reservationKey: stored.idempotency_key,
  invoiceId: stored.id,
  planId: stored.plan_id,
  amountCents: stored.amount_cents,
  currency: stored.currency
 })) return null;

 return {event, invoiceId: stored.id, reservationKey: stored.idempotency_key};
}

/** Resolve a single full test-mode invoice payment from an authenticated, bound webhook. */
export async function confirmReservedStripeTestPayment({secretKey, fetcher = fetch, ...webhook} = {}) {
 if (typeof secretKey !== 'string' || !/^sk_test_[A-Za-z0-9]+$/.test(secretKey)) {
  throw new Error('Stripe test payment disabled');
 }
 const matched = await verifyReservedStripeTestWebhook(webhook);
 if (!matched) return null;

 const session = matched.event.data.object;
 if (typeof session.invoice !== 'string' || !/^in_[A-Za-z0-9]+$/.test(session.invoice) ||
     typeof session.subscription !== 'string' || !/^sub_[A-Za-z0-9]+$/.test(session.subscription) ||
     !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0) return null;

 const payment = await confirmStripeTestInvoicePayment({
  secretKey, fetcher, invoiceId: session.invoice, amount: session.amount_total, currency: session.currency
 });
 return payment && {...matched, stripeInvoiceId: session.invoice, ...payment};
}

export async function confirmStripeTestInvoicePayment({secretKey, fetcher = fetch, invoiceId, amount, currency}) {
 if (typeof secretKey !== 'string' || !/^sk_test_[A-Za-z0-9]+$/.test(secretKey)) {
  throw new Error('Stripe test payment disabled');
 }
 const url = new URL('https://api.stripe.com/v1/invoice_payments');
 url.search = new URLSearchParams({invoice: invoiceId, status: 'paid', limit: '2'}).toString();
 let list;
 try {
  const response = await fetcher(url.href, {
   method: 'GET',
   redirect: 'error',
   headers: {Authorization: `Bearer ${secretKey}`, 'Stripe-Version': '2026-11-18.endive'},
   signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Stripe request failed');
  list = await response.json();
 } catch {
  throw new Error('Stripe invoice payments unavailable');
 }

 if (list?.object !== 'list' || list.has_more !== false ||
     !Array.isArray(list.data) || list.data.length !== 1) return null;

 const [payment] = list.data;
 const paymentId = payment?.payment?.payment_intent;
 if (payment?.object !== 'invoice_payment' || payment.status !== 'paid' ||
     payment.livemode !== false || payment.invoice !== invoiceId ||
     payment.amount_paid !== amount || payment.currency !== currency ||
     typeof payment.id !== 'string' || !/^inpay_[A-Za-z0-9]+$/.test(payment.id) ||
     payment.payment?.type !== 'payment_intent' ||
     typeof paymentId !== 'string' || !/^pi_[A-Za-z0-9]+$/.test(paymentId)) return null;

 return {
  stripeInvoicePaymentId: payment.id,
  externalPaymentId: paymentId
 };
}

/** Record verified Stripe test evidence once before financial activation. */
export async function recordReservedStripeTestPayment({db, ...input} = {}) {
 const verified = await confirmReservedStripeTestPayment({db, ...input});
 if (!verified) return {action: 'unmatched'};

 const {event, invoiceId, stripeInvoiceId, stripeInvoicePaymentId, externalPaymentId} = verified;
 const session = event.data.object;
 const values = [
  invoiceId, session.id, stripeInvoiceId, stripeInvoicePaymentId, externalPaymentId,
  event.id, session.amount_total, session.currency, session.subscription
 ];
 const saved = await db.query(`
  INSERT INTO commercial.stripe_test_payment_receipts
   (invoice_id, checkout_session_id, stripe_invoice_id, invoice_payment_id, payment_intent_id,
    event_id, amount_cents, currency, stripe_subscription_id)
  SELECT a.invoice_id,a.stripe_test_session_id,$3,$4,$5,$6,i.amount_cents,lower(i.currency),$9
  FROM commercial.checkout_attempts AS a
  JOIN commercial.invoices AS i ON i.id = a.invoice_id
  WHERE a.invoice_id = $1 AND a.stripe_test_session_id = $2 AND a.provider = 'stripe'
    AND i.amount_cents = $7 AND lower(i.currency) = $8
  ON CONFLICT DO NOTHING RETURNING payment_intent_id
 `, values);
 if (saved.rowCount === 1) return {action: 'recorded', externalPaymentId, invoiceId};

 const duplicate = await db.query(`
  SELECT 1 FROM commercial.stripe_test_payment_receipts
  WHERE invoice_id = $1 AND checkout_session_id = $2 AND stripe_invoice_id = $3
    AND invoice_payment_id = $4 AND payment_intent_id = $5
    AND amount_cents = $7 AND currency = $8 AND stripe_subscription_id = $9
    AND NOT EXISTS (
     SELECT 1 FROM commercial.stripe_test_payment_receipts
     WHERE event_id = $6 AND payment_intent_id <> $5
    )
 `, values);
 if (duplicate.rowCount === 1) return {action: 'duplicate', externalPaymentId, invoiceId};

 // Existing receipts can acquire the binding from a verified replay of their original event.
 const backfilled = await db.query(`
  UPDATE commercial.stripe_test_payment_receipts
  SET stripe_subscription_id = $9
  WHERE invoice_id = $1 AND checkout_session_id = $2 AND stripe_invoice_id = $3
    AND invoice_payment_id = $4 AND payment_intent_id = $5 AND event_id = $6
    AND amount_cents = $7 AND currency = $8 AND stripe_subscription_id IS NULL
  RETURNING payment_intent_id
 `, values);
 return backfilled.rowCount === 1 ? {action: 'duplicate', externalPaymentId, invoiceId} : {action: 'reconcile'};
}

/**
 * Explicitly enabled test mode only. The receipt commits before activation so
 * another delivery can retry the database function after a transient failure.
 * Pass an autocommit database adapter.
 */
export async function activateReservedStripeTestWebhook({db, enabled = false, ...input} = {}) {
 if (enabled !== true) return {action: 'disabled'};

 const receipt = await recordReservedStripeTestPayment({db, ...input});
 if (receipt.action !== 'recorded' && receipt.action !== 'duplicate') return receipt;

 const result = await db.query(
  'SELECT commercial.activate_stripe_test_receipt($1) AS subscription_id',
  [receipt.invoiceId]
 );
 const subscriptionId = result.rows[0]?.subscription_id;
 if (result.rowCount !== 1 || !uuid(subscriptionId)) throw new Error('Stripe test activation not confirmed');

 return {action: 'activated_test', externalPaymentId: receipt.externalPaymentId, subscriptionId};
}
