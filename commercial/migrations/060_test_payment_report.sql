BEGIN;
-- Internal database report only. Never represents live provider availability or real income.
CREATE ROLE payment_report_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE FUNCTION commercial.read_test_payment_report()
RETURNS TABLE(stripe_initial_cents numeric,stripe_renewal_cents numeric,stripe_refund_cents numeric,stripe_net_cents numeric,stripe_ledger_mismatches bigint,stripe_unactivated_receipts bigint,stripe_recovery_pending bigint,stripe_recovery_review bigint,stripe_cancel_pending bigint,stripe_cancel_review bigint,paynet_total bigint,paynet_matched bigint,paynet_pending bigint,paynet_expired bigint,paynet_invalid bigint,paynet_matched_cents numeric,paynet_review_open bigint,paynet_review_matched bigint,paynet_review_unchecked bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 WITH initial AS (
 SELECT p.id,p.amount_cents FROM commercial.test_payments p JOIN commercial.test_activations a ON a.payment_id=p.id WHERE p.provider='stripe_test'
 ), refunds AS (
 SELECT refund_id,amount_cents FROM commercial.stripe_test_initial_refunds UNION ALL SELECT refund_id,amount_cents FROM commercial.stripe_test_refunds
 ), expected AS (
 SELECT 'payment:'||id::text AS reference,'revenue' AS kind,amount_cents FROM initial
 UNION ALL SELECT l.reference,'revenue',n.amount_cents FROM commercial.stripe_test_renewals n JOIN commercial.test_ledger l ON l.renewal_invoice_id=n.stripe_invoice_id
 UNION ALL SELECT 'stripe_refund:'||refund_id,'expense',amount_cents FROM refunds
 ), mismatches AS (
 SELECT count(*) AS n FROM expected e LEFT JOIN commercial.test_ledger l USING(reference)
 WHERE l.id IS NULL OR l.kind<>e.kind OR l.amount_cents<>e.amount_cents OR l.currency<>'USD'
 ), totals AS (
 SELECT coalesce((SELECT sum(amount_cents::numeric) FROM initial),0) AS i,
 coalesce((SELECT sum(amount_cents::numeric) FROM commercial.stripe_test_renewals),0) AS n,
 coalesce((SELECT sum(amount_cents::numeric) FROM refunds),0) AS f
 ), receipts AS (
 SELECT invoice_id FROM commercial.stripe_test_payment_receipts UNION SELECT invoice_id FROM commercial.stripe_test_link_receipts
 ), reviews AS (
 SELECT h.outcome FROM commercial.paynet_fixture_review v LEFT JOIN LATERAL (
 SELECT c.outcome FROM commercial.paynet_fixture_review_checks c WHERE c.invoice_id=v.invoice_id AND c.reason=v.reason ORDER BY c.checked_at DESC LIMIT 1
 ) h ON true
 )
 SELECT t.i,t.n,t.f,t.i+t.n-t.f,
 (SELECT n FROM mismatches)+(SELECT count(*) FROM commercial.stripe_test_renewals n WHERE NOT EXISTS(SELECT 1 FROM commercial.test_ledger l WHERE l.renewal_invoice_id=n.stripe_invoice_id))+(SELECT count(*) FROM commercial.test_ledger l WHERE (l.reference LIKE 'stripe_refund:%' OR l.renewal_invoice_id IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM expected e WHERE e.reference=l.reference)),
 (SELECT count(*) FROM receipts r WHERE NOT EXISTS(SELECT 1 FROM commercial.test_activations a WHERE a.invoice_id=r.invoice_id)),
 (SELECT count(*) FROM commercial.stripe_test_recovery_jobs WHERE state='pending'),
 (SELECT count(*) FROM commercial.stripe_test_recovery_jobs WHERE state='review'),
 (SELECT count(*) FROM commercial.stripe_test_cancel_jobs WHERE state='pending'),
 (SELECT count(*) FROM commercial.stripe_test_cancel_jobs WHERE state='review'),
 p.total_orders,p.matched_orders,p.pending_orders,p.expired_orders,p.invalid_orders,p.matched_cents,
 (SELECT count(*) FROM reviews WHERE outcome='still_open'),(SELECT count(*) FROM reviews WHERE outcome='evidence_matched'),(SELECT count(*) FROM reviews WHERE outcome IS NULL)
 FROM totals t CROSS JOIN commercial.reconcile_paynet_fixtures() p
$fn$;
REVOKE ALL ON FUNCTION commercial.read_test_payment_report() FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO payment_report_worker;
GRANT EXECUTE ON FUNCTION commercial.read_test_payment_report() TO payment_report_worker;
COMMIT;
