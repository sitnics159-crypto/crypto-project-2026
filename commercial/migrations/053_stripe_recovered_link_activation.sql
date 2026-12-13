BEGIN;
-- Sandbox only. Verification and activation use disjoint credentials.
CREATE ROLE stripe_link_activation_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA commercial TO stripe_link_activation_worker;
CREATE FUNCTION commercial.list_stripe_test_activation_candidates(p_after uuid DEFAULT NULL,p_limit integer DEFAULT 5)
RETURNS TABLE(invoice_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>10 THEN RAISE EXCEPTION 'Invalid activation batch'; END IF;
 RETURN QUERY SELECT i.id FROM commercial.stripe_test_link_receipts r
 JOIN commercial.invoices i ON i.id=r.invoice_id
 JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 WHERE i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_session_id=r.session_id AND a.stripe_test_payment_link_id=r.payment_link_id
 AND i.user_id=r.user_id AND a.idempotency_key=r.reservation_key
 AND r.paid_at>=floor(extract(epoch FROM i.created_at))
 AND r.paid_at<least(extract(epoch FROM i.expires_at),a.stripe_test_expires_at)
 AND a.stripe_test_expires_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM commercial.test_activations v WHERE v.invoice_id=i.id)
 AND (p_after IS NULL OR i.id>p_after) ORDER BY i.id LIMIT p_limit;
END $fn$;
-- The activation role may read only the original order for fresh provider verification.
CREATE FUNCTION commercial.read_stripe_test_activation_order(p_invoice uuid)
RETURNS TABLE(invoice_id uuid,user_id uuid,reservation_key uuid,plan_id text,amount_cents integer,currency text,payment_link_id text,session_id text,created_at bigint,expires_at bigint)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 SELECT i.id,i.user_id,a.idempotency_key,i.plan_id::text,i.amount_cents,lower(i.currency::text),a.stripe_test_payment_link_id,a.stripe_test_session_id,
 floor(extract(epoch FROM i.created_at))::bigint,least(floor(extract(epoch FROM i.expires_at))::bigint,a.stripe_test_expires_at::bigint)
 FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 JOIN commercial.stripe_test_link_receipts r ON r.invoice_id=i.id
 WHERE i.id=p_invoice AND i.status IN ('pending','paid') AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending','paid')
 AND a.stripe_test_session_id=r.session_id AND a.stripe_test_payment_link_id=r.payment_link_id
 AND i.user_id=r.user_id AND a.idempotency_key=r.reservation_key AND a.stripe_test_expires_at IS NOT NULL;
$fn$;
-- Accept only the exact immutable evidence already recorded by a separate role.
-- Fresh provider validation is performed by the restricted runtime immediately
-- before calling this function; this does not eliminate the provider refund race.
CREATE FUNCTION commercial.activate_reverified_stripe_test_link(
 p_invoice uuid,p_user uuid,p_key uuid,p_link text,p_session text,p_stripe_invoice text,
 p_invoice_payment text,p_intent text,p_charge text,p_subscription text,p_paid bigint,p_amount integer,p_currency text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE r commercial.stripe_test_link_receipts%ROWTYPE;
BEGIN
 PERFORM 1 FROM commercial.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Activation reconciliation required'; END IF;
 SELECT * INTO r FROM commercial.stripe_test_link_receipts WHERE invoice_id=p_invoice;
 IF NOT FOUND OR ROW(r.user_id,r.reservation_key,r.payment_link_id,r.session_id,r.stripe_invoice_id,r.invoice_payment_id,r.payment_intent_id,r.charge_id,r.stripe_subscription_id,r.paid_at,r.amount_cents,r.currency)
 IS DISTINCT FROM ROW(p_user,p_key,p_link,p_session,p_stripe_invoice,p_invoice_payment,p_intent,p_charge,p_subscription,p_paid,p_amount,p_currency)
 THEN RAISE EXCEPTION 'Activation reconciliation required'; END IF;
 RETURN commercial.activate_verified_stripe_test_order(p_invoice);
END $fn$;
REVOKE ALL ON FUNCTION commercial.list_stripe_test_activation_candidates(uuid,integer),commercial.read_stripe_test_activation_order(uuid),commercial.activate_reverified_stripe_test_link(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.list_stripe_test_activation_candidates(uuid,integer),commercial.read_stripe_test_activation_order(uuid),commercial.activate_reverified_stripe_test_link(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text) TO stripe_link_activation_worker;
COMMIT;
