BEGIN;
-- Initial full Sandbox refunds only. Gross revenue is immutable.
CREATE TABLE commercial.stripe_test_initial_refunds(
 refund_id text PRIMARY KEY CHECK(refund_id ~ '^re_[A-Za-z0-9]+$'),
 payment_id uuid NOT NULL UNIQUE REFERENCES commercial.test_activations(payment_id),
 event_id text NOT NULL UNIQUE CHECK(event_id ~ '^evt_[A-Za-z0-9]+$'),
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 currency text NOT NULL CHECK(currency='usd'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON commercial.stripe_test_initial_refunds FROM PUBLIC;
CREATE FUNCTION commercial.apply_stripe_test_initial_refund(p_refund text,p_payment text,p_event text,p_amount integer,p_currency text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE p commercial.test_payments%ROWTYPE; sid uuid; uid uuid; sub_status text; provider_sub text; w_sub text; l_sub text;
BEGIN
 IF p_refund IS NULL OR p_refund !~ '^re_[A-Za-z0-9]+$' OR p_event IS NULL OR p_event !~ '^evt_[A-Za-z0-9]+$' OR p_payment IS NULL OR p_payment !~ '^pi_[A-Za-z0-9]+$' OR p_amount IS NULL OR p_amount<=0 OR p_currency IS DISTINCT FROM 'usd' THEN RETURN 'reconcile'; END IF;
 SELECT * INTO p FROM commercial.test_payments WHERE provider='stripe_test' AND external_payment_id=p_payment;
 IF NOT FOUND OR p.amount_cents IS DISTINCT FROM p_amount OR lower(p.currency) IS DISTINCT FROM p_currency THEN RETURN 'reconcile'; END IF;
 SELECT i.user_id INTO STRICT uid FROM commercial.invoices i WHERE i.id=p.invoice_id;
 PERFORM 1 FROM commercial.users WHERE id=uid FOR UPDATE;
 LOCK TABLE commercial.stripe_test_payment_receipts,commercial.stripe_test_link_receipts,commercial.stripe_test_renewals IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE commercial.stripe_test_refunds,commercial.stripe_test_initial_refunds IN SHARE ROW EXCLUSIVE MODE;
 SELECT s.id,s.status INTO sid,sub_status FROM commercial.test_activations a JOIN commercial.subscriptions s ON s.id=a.subscription_id JOIN commercial.invoices i ON i.id=a.invoice_id JOIN commercial.checkout_attempts c ON c.invoice_id=i.id
 WHERE a.payment_id=p.id AND a.invoice_id=p.invoice_id AND s.user_id=uid AND i.status='paid' AND c.status='paid' AND c.provider='stripe' AND c.provider_payment_id=p_payment FOR UPDATE OF s;
 IF NOT FOUND THEN RETURN 'reconcile'; END IF;
 SELECT stripe_subscription_id INTO w_sub FROM commercial.stripe_test_payment_receipts WHERE invoice_id=p.invoice_id AND payment_intent_id=p_payment;
 SELECT stripe_subscription_id INTO l_sub FROM commercial.stripe_test_link_receipts WHERE invoice_id=p.invoice_id AND payment_intent_id=p_payment;
 IF w_sub IS NOT NULL AND l_sub IS NOT NULL AND w_sub<>l_sub THEN RETURN 'reconcile'; END IF;
 provider_sub:=coalesce(w_sub,l_sub);
 IF provider_sub IS NULL THEN RETURN 'reconcile'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_refunds f WHERE f.refund_id=p_refund OR f.event_id=p_event OR f.payment_intent_id=p_payment) THEN RETURN 'reconcile'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_initial_refunds f WHERE f.refund_id=p_refund AND f.payment_id=p.id AND f.amount_cents=p_amount AND f.currency=p_currency)
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_initial_refunds f WHERE f.event_id=p_event AND f.refund_id<>p_refund) THEN RETURN 'duplicate'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_initial_refunds f WHERE f.refund_id=p_refund OR f.payment_id=p.id OR f.event_id=p_event) THEN RETURN 'reconcile'; END IF;
 -- Do not revoke a later paid period. Require manual reconciliation if renewed.
 IF sub_status<>'active' OR EXISTS(SELECT 1 FROM commercial.stripe_test_renewals n WHERE n.stripe_subscription_id=provider_sub OR n.payment_intent_id=p_payment) THEN RETURN 'reconcile'; END IF;
 INSERT INTO commercial.stripe_test_initial_refunds(refund_id,payment_id,event_id,amount_cents,currency) VALUES(p_refund,p.id,p_event,p_amount,p_currency);
 INSERT INTO commercial.test_ledger(kind,amount_cents,currency,reference) VALUES('expense',p_amount,upper(p_currency),'stripe_refund:'||p_refund);
 UPDATE commercial.subscriptions SET status='cancelled' WHERE id=sid;
 RETURN 'refunded_test';
END $fn$;
REVOKE ALL ON FUNCTION commercial.apply_stripe_test_initial_refund(text,text,text,integer,text) FROM PUBLIC;
-- Preserve existing renewal implementation and restricted caller ACL.
ALTER FUNCTION commercial.apply_stripe_test_refund(text,text,text,integer,text) RENAME TO apply_stripe_test_renewal_refund;
REVOKE ALL ON FUNCTION commercial.apply_stripe_test_renewal_refund(text,text,text,integer,text) FROM PUBLIC;
DO $fn$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='stripe_refund_worker') THEN
  REVOKE ALL ON FUNCTION commercial.apply_stripe_test_renewal_refund(text,text,text,integer,text) FROM stripe_refund_worker;
 END IF;
END $fn$;
CREATE FUNCTION commercial.apply_stripe_test_refund(p_refund text,p_payment text,p_event text,p_amount integer,p_currency text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM commercial.test_payments WHERE provider='stripe_test' AND external_payment_id=p_payment) THEN
  RETURN commercial.apply_stripe_test_initial_refund(p_refund,p_payment,p_event,p_amount,p_currency);
 END IF;
 LOCK TABLE commercial.stripe_test_refunds,commercial.stripe_test_initial_refunds IN SHARE ROW EXCLUSIVE MODE;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_initial_refunds f WHERE f.refund_id=p_refund OR f.event_id=p_event) THEN RETURN 'reconcile'; END IF;
 RETURN commercial.apply_stripe_test_renewal_refund(p_refund,p_payment,p_event,p_amount,p_currency);
END $fn$;
REVOKE ALL ON FUNCTION commercial.apply_stripe_test_refund(text,text,text,integer,text) FROM PUBLIC;
DO $fn$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='stripe_refund_worker') THEN
  GRANT EXECUTE ON FUNCTION commercial.apply_stripe_test_refund(text,text,text,integer,text) TO stripe_refund_worker;
 END IF;
END $fn$;
COMMIT;
