BEGIN;
CREATE ROLE stripe_cancel_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE TABLE commercial.stripe_test_cancel_jobs(
 payment_id uuid PRIMARY KEY REFERENCES commercial.stripe_test_initial_refunds(payment_id),
 stripe_subscription_id text NOT NULL UNIQUE CHECK(stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 12),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_token uuid UNIQUE, lease_until timestamptz,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','done','review')),
 last_result text,
 CHECK((lease_token IS NULL)=(lease_until IS NULL))
);
REVOKE ALL ON commercial.stripe_test_cancel_jobs FROM PUBLIC;
-- Seed from committed full refunds, including refunds recorded before deployment.
CREATE FUNCTION commercial.claim_stripe_test_cancel_jobs(p_limit integer DEFAULT 5)
RETURNS TABLE(payment_id uuid,stripe_subscription_id text,lease_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Invalid cancellation batch'; END IF;
 UPDATE commercial.stripe_test_cancel_jobs j SET state='review',lease_token=NULL,lease_until=NULL,last_result='retry_exhausted'
 WHERE j.state='pending' AND j.attempts>=12 AND (j.lease_until IS NULL OR j.lease_until<=clock_timestamp());
 INSERT INTO commercial.stripe_test_cancel_jobs(payment_id,stripe_subscription_id)
 SELECT f.payment_id,coalesce(w.stripe_subscription_id,l.stripe_subscription_id)
 FROM commercial.stripe_test_initial_refunds f JOIN commercial.test_payments p ON p.id=f.payment_id
 JOIN commercial.test_activations a ON a.payment_id=p.id JOIN commercial.subscriptions s ON s.id=a.subscription_id
 LEFT JOIN commercial.stripe_test_payment_receipts w ON w.invoice_id=p.invoice_id AND w.payment_intent_id=p.external_payment_id
 LEFT JOIN commercial.stripe_test_link_receipts l ON l.invoice_id=p.invoice_id AND l.payment_intent_id=p.external_payment_id
 WHERE p.provider='stripe_test' AND f.amount_cents=p.amount_cents AND s.status='cancelled'
 AND coalesce(w.stripe_subscription_id,l.stripe_subscription_id) IS NOT NULL
 AND (w.stripe_subscription_id IS NULL OR l.stripe_subscription_id IS NULL OR w.stripe_subscription_id=l.stripe_subscription_id)
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_cancel_jobs j WHERE j.payment_id=f.payment_id)
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_renewals n WHERE n.stripe_subscription_id=coalesce(w.stripe_subscription_id,l.stripe_subscription_id))
 ORDER BY f.payment_id LIMIT 50 ON CONFLICT DO NOTHING;
 RETURN QUERY WITH candidates AS (
 SELECT j.payment_id FROM commercial.stripe_test_cancel_jobs j WHERE j.state='pending' AND j.attempts<12
 AND j.next_attempt_at<=clock_timestamp() AND (j.lease_until IS NULL OR j.lease_until<=clock_timestamp())
 ORDER BY j.next_attempt_at,j.payment_id LIMIT p_limit FOR UPDATE SKIP LOCKED
 ) UPDATE commercial.stripe_test_cancel_jobs j SET attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '15 minutes'
 FROM candidates c WHERE j.payment_id=c.payment_id RETURNING j.payment_id,j.stripe_subscription_id,j.lease_token;
END $fn$;
CREATE FUNCTION commercial.finish_stripe_test_cancel_job(p_payment uuid,p_token uuid,p_result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF p_result IS NULL OR p_result NOT IN ('canceled','unavailable','reconcile') THEN RAISE EXCEPTION 'Invalid cancellation result'; END IF;
 UPDATE commercial.stripe_test_cancel_jobs j SET state=CASE WHEN p_result='canceled' THEN 'done' WHEN p_result='reconcile' OR j.attempts>=12 THEN 'review' ELSE 'pending' END,
 last_result=p_result,lease_token=NULL,lease_until=NULL,next_attempt_at=clock_timestamp()+make_interval(secs=>least(21600,60*(1<<least(j.attempts,9))))
 WHERE j.payment_id=p_payment AND j.lease_token=p_token AND j.state='pending' AND j.lease_until>clock_timestamp();
 RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION commercial.claim_stripe_test_cancel_jobs(integer),commercial.finish_stripe_test_cancel_job(uuid,uuid,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO stripe_cancel_worker;
GRANT EXECUTE ON FUNCTION commercial.claim_stripe_test_cancel_jobs(integer),commercial.finish_stripe_test_cancel_job(uuid,uuid,text) TO stripe_cancel_worker;
COMMIT;
