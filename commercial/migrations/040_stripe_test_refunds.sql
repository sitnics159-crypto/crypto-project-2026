BEGIN;
CREATE TABLE commercial.stripe_test_refunds (
 refund_id text PRIMARY KEY CHECK (refund_id ~ '^re_[A-Za-z0-9]+$'),
 payment_intent_id text NOT NULL UNIQUE REFERENCES commercial.stripe_test_renewals(payment_intent_id),
 event_id text NOT NULL UNIQUE CHECK (event_id ~ '^evt_[A-Za-z0-9]+$'),
 amount_cents integer NOT NULL CHECK (amount_cents > 0),
 currency text NOT NULL CHECK (currency = 'usd'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON commercial.stripe_test_refunds FROM PUBLIC;
-- Narrow sandbox scope: full refund of the latest renewal only, with a prior
-- unrefunded renewal. Other scenarios require reconciliation, not revocation.
CREATE FUNCTION commercial.apply_stripe_test_refund(p_refund text,p_payment text,p_event text,p_amount integer,p_currency text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, commercial AS $func$
DECLARE
 r commercial.stripe_test_renewals%ROWTYPE;
 sid uuid;
 current_end timestamptz;
 current_status text;
 prior_end timestamptz;
BEGIN
 SELECT * INTO r FROM commercial.stripe_test_renewals WHERE payment_intent_id=p_payment;
 IF NOT FOUND OR r.amount_cents IS DISTINCT FROM p_amount OR r.currency IS DISTINCT FROM p_currency THEN RETURN 'reconcile'; END IF;
 SELECT s.id,s.ends_at,s.status INTO sid,current_end,current_status
 FROM commercial.stripe_test_payment_receipts p
 JOIN commercial.test_activations a ON a.invoice_id=p.invoice_id
 JOIN commercial.subscriptions s ON s.id=a.subscription_id
 WHERE p.stripe_subscription_id=r.stripe_subscription_id FOR UPDATE OF s;
 IF NOT FOUND THEN RETURN 'reconcile'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_refunds f WHERE f.refund_id=p_refund AND f.payment_intent_id=p_payment AND f.amount_cents=p_amount AND f.currency=p_currency)
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_refunds f WHERE f.event_id=p_event AND f.refund_id<>p_refund) THEN RETURN 'duplicate'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_refunds f WHERE f.refund_id=p_refund OR f.payment_intent_id=p_payment OR f.event_id=p_event) THEN RETURN 'reconcile'; END IF;
 IF current_status <> 'active' OR current_end IS DISTINCT FROM r.period_end OR EXISTS(
 SELECT 1 FROM commercial.stripe_test_renewals n WHERE n.stripe_subscription_id=r.stripe_subscription_id AND n.period_end>r.period_end
 ) THEN RETURN 'reconcile'; END IF;
 SELECT max(n.period_end) INTO prior_end FROM commercial.stripe_test_renewals n
 WHERE n.stripe_subscription_id=r.stripe_subscription_id AND n.period_end<r.period_end
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_refunds f WHERE f.payment_intent_id=n.payment_intent_id);
 IF prior_end IS NULL OR prior_end <= (SELECT starts_at FROM commercial.subscriptions WHERE id=sid) THEN RETURN 'reconcile'; END IF;
 INSERT INTO commercial.stripe_test_refunds(refund_id,payment_intent_id,event_id,amount_cents,currency)
 VALUES(p_refund,p_payment,p_event,p_amount,p_currency);
 -- Existing ledger permits positive expenses only; reference identifies the
 -- compensating refund separately from operating expenses. Gross revenue stays intact.
 INSERT INTO commercial.test_ledger(kind,amount_cents,currency,reference)
 VALUES('expense',p_amount,upper(p_currency),'stripe_refund:'||p_refund);
 UPDATE commercial.subscriptions SET ends_at=prior_end WHERE id=sid;
 RETURN 'refunded_test';
END
$func$;
REVOKE ALL ON FUNCTION commercial.apply_stripe_test_refund(text,text,text,integer,text) FROM PUBLIC;
COMMIT;
