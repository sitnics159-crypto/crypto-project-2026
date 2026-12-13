BEGIN;
-- Bounded, cursor-based enumeration; only unresolved expired Sandbox orders.
CREATE FUNCTION commercial.list_expired_stripe_test_link_orders(p_after uuid DEFAULT NULL,p_limit integer DEFAULT 10)
RETURNS TABLE(invoice_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>50 THEN RAISE EXCEPTION 'Invalid recovery batch'; END IF;
 RETURN QUERY SELECT i.id FROM commercial.invoices i
 JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 WHERE i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_payment_link_id IS NOT NULL AND a.stripe_test_expires_at IS NOT NULL
 AND least(extract(epoch FROM i.expires_at),a.stripe_test_expires_at)<=extract(epoch FROM clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_link_receipts r WHERE r.invoice_id=i.id)
 AND (p_after IS NULL OR i.id>p_after) ORDER BY i.id LIMIT p_limit;
END $fn$;
REVOKE ALL ON FUNCTION commercial.list_expired_stripe_test_link_orders(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.list_expired_stripe_test_link_orders(uuid,integer) TO stripe_link_verification_worker;
COMMIT;
