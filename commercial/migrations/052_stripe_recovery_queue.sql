BEGIN;
-- Durable Sandbox evidence-recovery queue. No entitlement or payment writes.
CREATE TABLE commercial.stripe_test_recovery_jobs(
 invoice_id uuid PRIMARY KEY REFERENCES commercial.invoices(id),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 12),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_token uuid UNIQUE, lease_until timestamptz,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','done','review')),
 last_result text,
 CHECK ((lease_token IS NULL)=(lease_until IS NULL))
);
REVOKE ALL ON commercial.stripe_test_recovery_jobs FROM PUBLIC;
CREATE FUNCTION commercial.claim_stripe_test_recovery_jobs(p_limit integer DEFAULT 5)
RETURNS TABLE(invoice_id uuid,lease_token uuid,attempts integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>10 THEN RAISE EXCEPTION 'Invalid recovery batch'; END IF;
 -- Terminal failures remain visible for manual review, including a crash on the last attempt.
 UPDATE commercial.stripe_test_recovery_jobs j SET state='review',lease_token=NULL,lease_until=NULL,last_result='retry_exhausted'
 WHERE j.state='pending' AND j.attempts>=12 AND (j.lease_until IS NULL OR j.lease_until<=clock_timestamp());
 INSERT INTO commercial.stripe_test_recovery_jobs(invoice_id)
 SELECT i.id FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
 WHERE i.status='pending' AND i.plan_id='pro' AND i.amount_cents=2900 AND i.currency='USD'
 AND a.provider='stripe' AND a.method='card' AND a.status IN ('created','pending')
 AND a.stripe_test_payment_link_id IS NOT NULL AND a.stripe_test_expires_at IS NOT NULL
 AND least(extract(epoch FROM i.expires_at),a.stripe_test_expires_at)<=extract(epoch FROM clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_link_receipts r WHERE r.invoice_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM commercial.stripe_test_recovery_jobs j WHERE j.invoice_id=i.id)
 ORDER BY i.id LIMIT 50 ON CONFLICT ON CONSTRAINT stripe_test_recovery_jobs_pkey DO NOTHING;
 RETURN QUERY WITH candidates AS (
 SELECT j.invoice_id FROM commercial.stripe_test_recovery_jobs j
 WHERE j.state='pending' AND j.attempts<12 AND j.next_attempt_at<=clock_timestamp()
 AND (j.lease_until IS NULL OR j.lease_until<=clock_timestamp())
 ORDER BY j.next_attempt_at,j.invoice_id LIMIT p_limit FOR UPDATE SKIP LOCKED
 ) UPDATE commercial.stripe_test_recovery_jobs j
 SET attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '15 minutes'
 FROM candidates c WHERE j.invoice_id=c.invoice_id
 RETURNING j.invoice_id,j.lease_token,j.attempts;
END $fn$;
CREATE FUNCTION commercial.finish_stripe_test_recovery_job(p_invoice uuid,p_token uuid,p_result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
BEGIN
 IF p_result IS NULL OR p_result NOT IN ('recorded','duplicate','not_found','unavailable','reconcile','blocked','mismatch') THEN RAISE EXCEPTION 'Invalid recovery result'; END IF;
 UPDATE commercial.stripe_test_recovery_jobs j SET
 state=CASE WHEN EXISTS(SELECT 1 FROM commercial.stripe_test_link_receipts r WHERE r.invoice_id=p_invoice) THEN 'done'
 WHEN p_result IN ('recorded','duplicate','mismatch','blocked') OR j.attempts>=12 THEN 'review' ELSE 'pending' END,
 last_result=p_result,lease_token=NULL,lease_until=NULL,
 next_attempt_at=clock_timestamp()+make_interval(secs=>least(21600,60*(1<<least(j.attempts,9))))
 WHERE j.invoice_id=p_invoice AND j.lease_token=p_token AND j.state='pending' AND j.lease_until>clock_timestamp();
 RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION commercial.claim_stripe_test_recovery_jobs(integer),commercial.finish_stripe_test_recovery_job(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.claim_stripe_test_recovery_jobs(integer),commercial.finish_stripe_test_recovery_job(uuid,uuid,text) TO stripe_link_verification_worker;
COMMIT;
