BEGIN;
-- Sandbox only. Caller must independently retrieve and verify the Stripe
-- session and its exact stored Payment Link before invoking this function.
-- No receipt creation, payment recording or subscription activation here.
CREATE FUNCTION commercial.bind_verified_stripe_test_link_session(
 p_user uuid,p_invoice uuid,p_key uuid,p_link text,p_session text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'pg_catalog','commercial'
AS $function$
DECLARE v_session text;
BEGIN
 IF p_link IS NULL OR length(p_link)>200 OR p_link !~ '^plink_[A-Za-z0-9]+$'
 OR p_session IS NULL OR length(p_session)>255 OR p_session !~ '^cs_test_[A-Za-z0-9]+$' THEN
  RAISE EXCEPTION 'Invalid test link session';
 END IF;
 PERFORM 1 FROM commercial.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 UPDATE commercial.checkout_attempts a SET stripe_test_session_id=p_session
 FROM commercial.invoices i
 WHERE a.invoice_id=i.id AND i.id=p_invoice AND i.user_id=p_user
 AND a.idempotency_key=p_key AND a.provider='stripe' AND a.method='card'
 AND a.stripe_test_payment_link_id=p_link
 AND a.status IN ('created','pending') AND i.status='pending'
 AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND i.expires_at>clock_timestamp()
 AND a.stripe_test_expires_at>extract(epoch FROM clock_timestamp())
 AND (a.stripe_test_session_id IS NULL OR a.stripe_test_session_id=p_session)
 RETURNING a.stripe_test_session_id INTO v_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 RETURN v_session;
END $function$;
REVOKE ALL ON FUNCTION commercial.bind_verified_stripe_test_link_session(uuid,uuid,uuid,text,text) FROM PUBLIC;
-- No grant until the dedicated API-verification role and refund/expiry
-- checks are implemented. Neither existing worker gains this permission.
COMMIT;
