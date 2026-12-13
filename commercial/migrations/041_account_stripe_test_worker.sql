BEGIN;
-- Apply only to the isolated Sandbox database; requires dedicated worker role.
CREATE OR REPLACE FUNCTION commercial.reserve_account_stripe_test_order(p_issuer text, p_subject text)
 RETURNS TABLE(user_id uuid, invoice_id uuid, reservation_key uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'commercial'
AS $function$
DECLARE v_user uuid; v_invoice uuid; v_key uuid; v_count bigint;
BEGIN
 IF p_issuer IS NULL OR length(p_issuer) NOT BETWEEN 1 AND 512 OR p_subject IS NULL OR length(p_subject) NOT BETWEEN 1 AND 255 THEN RAISE EXCEPTION 'Invalid identity'; END IF;
 SELECT u.id INTO v_user FROM commercial.neon_identities i JOIN commercial.users u ON u.id=i.user_id WHERE i.issuer=p_issuer AND i.subject=p_subject FOR UPDATE OF u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unbound account'; END IF;
 IF NOT EXISTS(SELECT 1 FROM commercial.plans p WHERE p.id='pro' AND p.price_cents=2900 AND p.currency='USD') THEN RAISE EXCEPTION 'Invalid test catalog'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.subscriptions s WHERE s.user_id=v_user AND s.status='active') THEN RAISE EXCEPTION 'Existing subscription'; END IF;
 SELECT count(*) INTO v_count FROM commercial.invoices i WHERE i.user_id=v_user AND i.status='pending';
 IF v_count>0 THEN
  IF v_count<>1 THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
  SELECT i.id,a.idempotency_key INTO v_invoice,v_key FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
  WHERE i.user_id=v_user AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
    AND i.expires_at>clock_timestamp() AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending');
  IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 ELSE
  INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at)
   VALUES(v_user,'pro',2900,'USD',clock_timestamp()+interval '1 hour') RETURNING id INTO v_invoice;
  INSERT INTO commercial.checkout_attempts(invoice_id,provider,method)
   VALUES(v_invoice,'stripe','card') RETURNING idempotency_key INTO v_key;
 END IF;
 RETURN QUERY SELECT v_user,v_invoice,v_key;
END $function$;
CREATE OR REPLACE FUNCTION commercial.record_account_stripe_test_session(p_user uuid, p_invoice uuid, p_key uuid, p_session text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'commercial'
AS $function$
DECLARE v_session text;
BEGIN
 IF p_session IS NULL OR length(p_session)>255 OR p_session !~ '^cs_test_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'Invalid test session'; END IF;
 UPDATE commercial.checkout_attempts a SET stripe_test_session_id=p_session
 FROM commercial.invoices i WHERE a.invoice_id=i.id AND i.id=p_invoice AND i.user_id=p_user AND a.idempotency_key=p_key
  AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD' AND i.expires_at>clock_timestamp()
  AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
  AND (a.stripe_test_session_id IS NULL OR a.stripe_test_session_id=p_session)
 RETURNING a.stripe_test_session_id INTO v_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 RETURN v_session;
END $function$;
REVOKE ALL ON FUNCTION commercial.reserve_account_stripe_test_order(text,text), commercial.record_account_stripe_test_session(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.reserve_account_stripe_test_order(text,text), commercial.record_account_stripe_test_session(uuid,uuid,uuid,text) TO stripe_checkout_worker;
COMMIT;
