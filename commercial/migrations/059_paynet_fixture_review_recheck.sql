BEGIN;
-- Rechecks historical fixture observations; never changes orders, receipts, ledger or access.
CREATE ROLE paynet_fixture_recheck_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE TABLE commercial.paynet_fixture_review_checks(
 invoice_id uuid NOT NULL,
 reason text NOT NULL,
 checked_at timestamptz NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('still_open','evidence_matched')),
 PRIMARY KEY(invoice_id,reason,checked_at),
 FOREIGN KEY(invoice_id,reason) REFERENCES commercial.paynet_fixture_review(invoice_id,reason)
);
REVOKE ALL ON commercial.paynet_fixture_review_checks FROM PUBLIC;
CREATE FUNCTION commercial.recheck_paynet_fixture_review(p_limit integer DEFAULT 100)
RETURNS TABLE(checked_cases bigint,matched_cases bigint,open_cases bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE at_time timestamptz:=clock_timestamp();
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>100 THEN RAISE EXCEPTION 'invalid recheck limit'; END IF;
 -- Serialize bounded batches, including across runtime instances.
 PERFORM pg_advisory_xact_lock(58059,1);
 at_time:=clock_timestamp();
 RETURN QUERY
 WITH candidates AS (
 SELECT v.invoice_id,v.reason
 FROM commercial.paynet_fixture_review v
 LEFT JOIN LATERAL (
 SELECT h.checked_at,h.outcome FROM commercial.paynet_fixture_review_checks h
 WHERE h.invoice_id=v.invoice_id AND h.reason=v.reason ORDER BY h.checked_at DESC LIMIT 1
 ) last_check ON true
 WHERE last_check.checked_at IS NULL OR last_check.checked_at<=at_time-interval '15 minutes'
 ORDER BY last_check.checked_at NULLS FIRST,v.invoice_id,v.reason LIMIT p_limit
 ), observed AS (
 SELECT c.invoice_id,c.reason,CASE WHEN r.invoice_id IS NOT NULL AND r.paid_at>=o.created_at
 AND r.paid_at<=o.expires_at AND r.paid_at<=at_time THEN 'evidence_matched' ELSE 'still_open' END AS outcome
 FROM candidates c JOIN commercial.paynet_fixture_orders o ON o.invoice_id=c.invoice_id
 LEFT JOIN commercial.paynet_fixture_receipts r ON r.invoice_id=c.invoice_id
 ), saved AS (
 INSERT INTO commercial.paynet_fixture_review_checks(invoice_id,reason,checked_at,outcome)
 SELECT o.invoice_id,o.reason,at_time,o.outcome FROM observed o RETURNING outcome
 )
 SELECT count(*),count(*) FILTER(WHERE s.outcome='evidence_matched'),count(*) FILTER(WHERE s.outcome='still_open') FROM saved s;
END $fn$;
REVOKE ALL ON FUNCTION commercial.recheck_paynet_fixture_review(integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO paynet_fixture_recheck_worker;
GRANT EXECUTE ON FUNCTION commercial.recheck_paynet_fixture_review(integer) TO paynet_fixture_recheck_worker;
COMMIT;
