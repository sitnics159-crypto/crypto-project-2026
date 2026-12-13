BEGIN;
CREATE ROLE stripe_link_verification_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA commercial TO stripe_link_verification_worker;
CREATE FUNCTION commercial.read_stripe_test_link_order(p_invoice uuid)
RETURNS TABLE(invoice_id uuid,user_id uuid,reservation_key uuid,plan_id text,amount_cents integer,currency text,payment_link_id text,session_id text,created_at bigint,expires_at bigint)
LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog,commercial AS $fn$
 SELECT i.id,i.user_id,a.idempotency_key,i.plan_id::text,i.amount_cents,lower(i.currency::text),a.stripe_test_payment_link_id,a.stripe_test_session_id,
 floor(extract(epoch FROM i.created_at))::bigint,
 least(floor(extract(epoch FROM i.expires_at))::bigint,a.stripe_test_expires_at::bigint)
 FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 WHERE i.id=p_invoice AND i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_payment_link_id IS NOT NULL AND i.expires_at>clock_timestamp()
 AND a.stripe_test_expires_at>extract(epoch FROM clock_timestamp());
$fn$;
REVOKE ALL ON FUNCTION commercial.read_stripe_test_link_order(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.read_stripe_test_link_order(uuid) TO stripe_link_verification_worker;
GRANT EXECUTE ON FUNCTION commercial.bind_verified_stripe_test_link_session(uuid,uuid,uuid,text,text) TO stripe_link_verification_worker;
COMMIT;
