BEGIN;
-- Sandbox evidence only; no subscription or financial ledger mutation.
CREATE TABLE commercial.stripe_test_link_receipts (
 invoice_id uuid PRIMARY KEY REFERENCES commercial.invoices(id),
 user_id uuid NOT NULL REFERENCES commercial.users(id),
 reservation_key uuid NOT NULL UNIQUE,
 payment_link_id text NOT NULL UNIQUE CHECK(payment_link_id ~ '^plink_[A-Za-z0-9]+$' AND length(payment_link_id)<=200),
 session_id text NOT NULL UNIQUE CHECK(session_id ~ '^cs_test_[A-Za-z0-9]+$' AND length(session_id)<=255),
 stripe_invoice_id text NOT NULL UNIQUE CHECK(stripe_invoice_id ~ '^in_[A-Za-z0-9]+$' AND length(stripe_invoice_id)<=255),
 invoice_payment_id text NOT NULL UNIQUE CHECK(invoice_payment_id ~ '^inpay_[A-Za-z0-9]+$' AND length(invoice_payment_id)<=255),
 payment_intent_id text NOT NULL UNIQUE CHECK(payment_intent_id ~ '^pi_[A-Za-z0-9]+$' AND length(payment_intent_id)<=255),
 charge_id text NOT NULL UNIQUE CHECK(charge_id ~ '^ch_[A-Za-z0-9]+$' AND length(charge_id)<=255),
 stripe_subscription_id text NOT NULL UNIQUE CHECK(stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$' AND length(stripe_subscription_id)<=255),
 paid_at bigint NOT NULL CHECK(paid_at>0),
 amount_cents integer NOT NULL CHECK(amount_cents=2900),
 currency text NOT NULL CHECK(currency='usd'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON commercial.stripe_test_link_receipts FROM PUBLIC;
CREATE FUNCTION commercial.record_verified_stripe_test_link_receipt(
 p_invoice uuid,p_user uuid,p_key uuid,p_link text,p_session text,p_stripe_invoice text,
 p_invoice_payment text,p_intent text,p_charge text,p_subscription text,p_paid bigint,p_amount integer,p_currency text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,commercial AS $fn$
DECLARE existing commercial.stripe_test_link_receipts%ROWTYPE;
BEGIN
 IF p_amount IS DISTINCT FROM 2900 OR p_currency IS DISTINCT FROM 'usd' OR p_paid IS NULL THEN
  RAISE EXCEPTION 'Receipt reconciliation required';
 END IF;
 PERFORM 1 FROM commercial.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receipt reconciliation required'; END IF;
 SELECT * INTO existing FROM commercial.stripe_test_link_receipts WHERE invoice_id=p_invoice;
 IF FOUND THEN
  IF ROW(existing.user_id,existing.reservation_key,existing.payment_link_id,existing.session_id,existing.stripe_invoice_id,existing.invoice_payment_id,existing.payment_intent_id,existing.charge_id,existing.stripe_subscription_id,existing.paid_at,existing.amount_cents,existing.currency)
   IS NOT DISTINCT FROM ROW(p_user,p_key,p_link,p_session,p_stripe_invoice,p_invoice_payment,p_intent,p_charge,p_subscription,p_paid,p_amount,p_currency)
  THEN RETURN 'duplicate'; END IF;
  RAISE EXCEPTION 'Receipt reconciliation required';
 END IF;
 PERFORM 1 FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 WHERE i.id=p_invoice AND i.user_id=p_user AND a.idempotency_key=p_key
 AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=p_amount AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_payment_link_id=p_link AND a.stripe_test_session_id=p_session
 AND p_paid>=floor(extract(epoch FROM i.created_at))
 AND p_paid<extract(epoch FROM i.expires_at) AND p_paid<a.stripe_test_expires_at
 AND p_paid<=extract(epoch FROM clock_timestamp())
 FOR UPDATE OF i,a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receipt reconciliation required'; END IF;
 INSERT INTO commercial.stripe_test_link_receipts(invoice_id,user_id,reservation_key,payment_link_id,session_id,stripe_invoice_id,invoice_payment_id,payment_intent_id,charge_id,stripe_subscription_id,paid_at,amount_cents,currency)
 VALUES(p_invoice,p_user,p_key,p_link,p_session,p_stripe_invoice,p_invoice_payment,p_intent,p_charge,p_subscription,p_paid,p_amount,p_currency);
 RETURN 'recorded';
END $fn$;
REVOKE ALL ON FUNCTION commercial.record_verified_stripe_test_link_receipt(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.record_verified_stripe_test_link_receipt(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text) TO stripe_link_verification_worker;
COMMIT;
