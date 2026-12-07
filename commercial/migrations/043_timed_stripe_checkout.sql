BEGIN;
-- Explicit isolated Sandbox installation only.
ALTER TABLE commercial.checkout_attempts ADD COLUMN IF NOT EXISTS stripe_test_expires_at bigint CHECK (stripe_test_expires_at IS NULL OR (stripe_test_expires_at > 0 AND provider='stripe'));
CREATE OR REPLACE FUNCTION commercial.reserve_timed_stripe_test_order(p_issuer text, p_subject text)
 RETURNS TABLE(user_id uuid, invoice_id uuid, reservation_key uuid, session_expires_at bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'commercial'
AS $function$
DECLARE v_user uuid; v_invoice uuid; v_key uuid; v_count bigint; v_expiry bigint; v_now timestamptz;
BEGIN
 IF p_issuer IS NULL OR length(p_issuer) NOT BETWEEN 1 AND 512 OR p_subject IS NULL OR length(p_subject) NOT BETWEEN 1 AND 255 THEN RAISE EXCEPTION 'Invalid identity'; END IF;
 SELECT u.id INTO v_user FROM commercial.neon_identities i JOIN commercial.users u ON u.id=i.user_id WHERE i.issuer=p_issuer AND i.subject=p_subject FOR UPDATE OF u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unbound account'; END IF;
 IF NOT EXISTS(SELECT 1 FROM commercial.plans p WHERE p.id='pro' AND p.price_cents=2900 AND p.currency='USD') THEN RAISE EXCEPTION 'Invalid test catalog'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.subscriptions s WHERE s.user_id=v_user AND s.status='active') THEN RAISE EXCEPTION 'Existing subscription'; END IF;
 SELECT count(*) INTO v_count FROM commercial.invoices i WHERE i.user_id=v_user AND i.status='pending';
 IF v_count>0 THEN
  IF v_count<>1 THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
  SELECT i.id,a.idempotency_key,a.stripe_test_expires_at INTO v_invoice,v_key,v_expiry FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
  WHERE i.user_id=v_user AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
    AND i.expires_at>clock_timestamp() AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending');
  IF NOT FOUND OR v_expiry IS NULL THEN RAISE EXCEPTION 'Checkout reconciliation required'; END IF;
 ELSE
  v_now:=clock_timestamp();
  v_expiry:=floor(extract(epoch FROM v_now))::bigint+2700;
  INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at)
   VALUES(v_user,'pro',2900,'USD',v_now+interval '1 hour') RETURNING id INTO v_invoice;
  INSERT INTO commercial.checkout_attempts(invoice_id,provider,method,stripe_test_expires_at)
   VALUES(v_invoice,'stripe','card',v_expiry) RETURNING idempotency_key INTO v_key;
 END IF;
 RETURN QUERY SELECT v_user,v_invoice,v_key,v_expiry;
END $function$;
REVOKE ALL ON FUNCTION commercial.reserve_timed_stripe_test_order(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.reserve_timed_stripe_test_order(text,text) TO stripe_checkout_worker;
COMMIT;
