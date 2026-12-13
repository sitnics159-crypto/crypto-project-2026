BEGIN;
-- Dedicated expired-order evidence recovery. No subscription activation grant.
CREATE FUNCTION commercial.read_expired_stripe_test_link_order(p_invoice uuid)
RETURNS TABLE(invoice_id uuid,user_id uuid,reservation_key uuid,plan_id text,amount_cents integer,currency text,payment_link_id text,session_id text,created_at bigint,expires_at bigint)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 SELECT i.id,i.user_id,a.idempotency_key,i.plan_id::text,i.amount_cents,lower(i.currency::text),a.stripe_test_payment_link_id,a.stripe_test_session_id,
 floor(extract(epoch FROM i.created_at))::bigint,least(floor(extract(epoch FROM i.expires_at))::bigint,a.stripe_test_expires_at::bigint)
 FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 WHERE i.id=p_invoice AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_payment_link_id IS NOT NULL AND a.stripe_test_expires_at IS NOT NULL
 AND least(extract(epoch FROM i.expires_at),a.stripe_test_expires_at)<=extract(epoch FROM clock_timestamp());
$fn$;
REVOKE ALL ON FUNCTION commercial.read_expired_stripe_test_link_order(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.read_expired_stripe_test_link_order(uuid) TO stripe_link_verification_worker;

CREATE FUNCTION commercial.recover_verified_stripe_test_link_receipt(
 p_invoice uuid,p_user uuid,p_key uuid,p_link text,p_session text,p_stripe_invoice text,
 p_invoice_payment text,p_intent text,p_charge text,p_subscription text,p_paid bigint,p_amount integer,p_currency text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE bound uuid;
BEGIN
 IF p_session IS NULL OR length(p_session)>255 OR p_session !~ '^cs_test_[A-Za-z0-9]+$' OR p_paid IS NULL
 OR p_amount IS DISTINCT FROM 2900 OR p_currency IS DISTINCT FROM 'usd' THEN
  RAISE EXCEPTION 'Receipt reconciliation required';
 END IF;
 PERFORM 1 FROM commercial.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receipt reconciliation required'; END IF;
 -- Match the same lock order as unified activation before acquiring order locks.
 LOCK TABLE commercial.stripe_test_payment_receipts,commercial.stripe_test_link_receipts,commercial.stripe_test_renewals IN SHARE ROW EXCLUSIVE MODE;
 UPDATE commercial.checkout_attempts a SET stripe_test_session_id=p_session
 FROM commercial.invoices i WHERE a.invoice_id=i.id AND i.id=p_invoice AND i.user_id=p_user
 AND a.idempotency_key=p_key AND a.provider='stripe' AND a.method='card'
 AND a.stripe_test_payment_link_id=p_link AND (a.stripe_test_session_id IS NULL OR a.stripe_test_session_id=p_session)
 AND i.status='pending' AND a.status IN ('created','pending') AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.stripe_test_expires_at IS NOT NULL
 AND least(extract(epoch FROM i.expires_at),a.stripe_test_expires_at)<=extract(epoch FROM clock_timestamp())
 AND p_paid>=floor(extract(epoch FROM i.created_at))
 AND p_paid<least(floor(extract(epoch FROM i.expires_at))::bigint,a.stripe_test_expires_at)
 AND p_paid<=extract(epoch FROM clock_timestamp())
 RETURNING a.invoice_id INTO bound;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receipt reconciliation required'; END IF;
 RETURN commercial.record_verified_stripe_test_link_receipt(p_invoice,p_user,p_key,p_link,p_session,p_stripe_invoice,p_invoice_payment,p_intent,p_charge,p_subscription,p_paid,p_amount,p_currency);
END $fn$;
REVOKE ALL ON FUNCTION commercial.recover_verified_stripe_test_link_receipt(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.recover_verified_stripe_test_link_receipt(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text) TO stripe_link_verification_worker;
COMMIT;
