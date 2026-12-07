BEGIN;
-- Isolated Sandbox only. No payment receipt or subscription activation.
ALTER TABLE commercial.checkout_attempts
 ADD COLUMN stripe_test_payment_link_id text
 CHECK (stripe_test_payment_link_id IS NULL OR
 (provider='stripe' AND stripe_test_payment_link_id ~ '^plink_[A-Za-z0-9]+$'
 AND length(stripe_test_payment_link_id)<=200));
CREATE UNIQUE INDEX checkout_attempts_stripe_test_payment_link_unique
 ON commercial.checkout_attempts(stripe_test_payment_link_id)
 WHERE stripe_test_payment_link_id IS NOT NULL;
CREATE FUNCTION commercial.record_account_stripe_test_link(p_user uuid,p_invoice uuid,p_key uuid,p_link text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'pg_catalog','commercial'
AS $function$
DECLARE v_link text;
BEGIN
 IF p_link IS NULL OR length(p_link)>200 OR p_link !~ '^plink_[A-Za-z0-9]+$' THEN
  RAISE EXCEPTION 'Invalid test payment link';
 END IF;
 PERFORM 1 FROM commercial.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 UPDATE commercial.checkout_attempts a SET stripe_test_payment_link_id=p_link
 FROM commercial.invoices i
 WHERE a.invoice_id=i.id AND i.id=p_invoice AND i.user_id=p_user
 AND a.idempotency_key=p_key AND a.provider='stripe' AND a.method='card'
 AND a.status IN ('created','pending') AND i.status='pending'
 AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND i.expires_at>clock_timestamp()
 AND a.stripe_test_expires_at>extract(epoch FROM clock_timestamp())
 AND a.stripe_test_session_id IS NULL
 AND (a.stripe_test_payment_link_id IS NULL OR a.stripe_test_payment_link_id=p_link)
 RETURNING a.stripe_test_payment_link_id INTO v_link;
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 RETURN v_link;
END $function$;
REVOKE ALL ON FUNCTION commercial.record_account_stripe_test_link(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.record_account_stripe_test_link(uuid,uuid,uuid,text) TO stripe_checkout_worker;
-- Do not allow the existing direct Checkout session writer to attach a session
-- to a Payment Link reservation. A dedicated authenticated reconciliation
-- function must be implemented and tested before that route can be enabled.
CREATE OR REPLACE FUNCTION commercial.record_account_stripe_test_session(p_user uuid,p_invoice uuid,p_key uuid,p_session text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'pg_catalog','commercial'
AS $function$
DECLARE v_session text;
BEGIN
 IF p_session IS NULL OR length(p_session)>255 OR p_session !~ '^cs_test_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'Invalid test session'; END IF;
 UPDATE commercial.checkout_attempts a SET stripe_test_session_id=p_session
 FROM commercial.invoices i WHERE a.invoice_id=i.id AND i.id=p_invoice AND i.user_id=p_user AND a.idempotency_key=p_key
 AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD' AND i.expires_at>clock_timestamp()
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_payment_link_id IS NULL
 AND (a.stripe_test_session_id IS NULL OR a.stripe_test_session_id=p_session)
 RETURNING a.stripe_test_session_id INTO v_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 RETURN v_session;
END $function$;
REVOKE ALL ON FUNCTION commercial.record_account_stripe_test_session(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.record_account_stripe_test_session(uuid,uuid,uuid,text) TO stripe_checkout_worker;
COMMIT;
