BEGIN;
-- Isolated review journal; no payment or entitlement writes.
CREATE ROLE paynet_fixture_review_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE TABLE commercial.paynet_fixture_review(
 invoice_id uuid NOT NULL REFERENCES commercial.paynet_fixture_orders(invoice_id),
 reason text NOT NULL CHECK(reason IN ('expired_unpaid','invalid_receipt_time')),
 detected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(invoice_id,reason)
);
REVOKE ALL ON commercial.paynet_fixture_review FROM PUBLIC;
CREATE FUNCTION commercial.collect_paynet_fixture_review(p_limit integer DEFAULT 100)
RETURNS TABLE(new_cases bigint,total_cases bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE inserted bigint;
BEGIN
 IF p_limit IS NULL OR p_limit<1 OR p_limit>100 THEN RAISE EXCEPTION 'invalid review limit'; END IF;
 WITH candidates AS (
 SELECT o.invoice_id,CASE WHEN r.invoice_id IS NULL THEN 'expired_unpaid' ELSE 'invalid_receipt_time' END AS reason
 FROM commercial.paynet_fixture_orders o LEFT JOIN commercial.paynet_fixture_receipts r ON r.invoice_id=o.invoice_id
 WHERE (r.invoice_id IS NULL AND o.expires_at<=statement_timestamp())
 OR (r.invoice_id IS NOT NULL AND (r.paid_at<o.created_at OR r.paid_at>o.expires_at OR r.paid_at>statement_timestamp()))
 ), queued AS (
 SELECT c.invoice_id,c.reason FROM candidates c
 WHERE NOT EXISTS(SELECT 1 FROM commercial.paynet_fixture_review v WHERE v.invoice_id=c.invoice_id AND v.reason=c.reason)
 ORDER BY c.invoice_id,c.reason LIMIT p_limit
 )
 INSERT INTO commercial.paynet_fixture_review(invoice_id,reason)
 SELECT q.invoice_id,q.reason FROM queued q ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 RETURN QUERY SELECT inserted,count(*) FROM commercial.paynet_fixture_review;
END $fn$;
REVOKE ALL ON FUNCTION commercial.collect_paynet_fixture_review(integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO paynet_fixture_review_worker;
GRANT EXECUTE ON FUNCTION commercial.collect_paynet_fixture_review(integer) TO paynet_fixture_review_worker;
COMMIT;
