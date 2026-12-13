BEGIN;
-- Read-only aggregate reconciliation of synthetic Paynet fixtures.
CREATE FUNCTION commercial.reconcile_paynet_fixtures()
RETURNS TABLE(total_orders bigint,matched_orders bigint,pending_orders bigint,expired_orders bigint,invalid_orders bigint,matched_cents numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 WITH classified AS (
 SELECT o.amount_cents,CASE
 WHEN r.invoice_id IS NOT NULL AND (r.paid_at<o.created_at OR r.paid_at>o.expires_at OR r.paid_at>statement_timestamp()) THEN 'invalid'
 WHEN r.invoice_id IS NOT NULL THEN 'matched'
 WHEN o.expires_at<=statement_timestamp() THEN 'expired'
 ELSE 'pending' END AS state
 FROM commercial.paynet_fixture_orders o LEFT JOIN commercial.paynet_fixture_receipts r ON r.invoice_id=o.invoice_id
 )
 SELECT count(*),count(*) FILTER(WHERE state='matched'),count(*) FILTER(WHERE state='pending'),count(*) FILTER(WHERE state='expired'),count(*) FILTER(WHERE state='invalid'),coalesce(sum(amount_cents::numeric) FILTER(WHERE state='matched'),0)
 FROM classified
$fn$;
REVOKE ALL ON FUNCTION commercial.reconcile_paynet_fixtures() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.reconcile_paynet_fixtures() TO paynet_fixture_worker;
COMMIT;
