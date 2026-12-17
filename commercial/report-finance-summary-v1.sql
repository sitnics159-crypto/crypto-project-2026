-- Report-specific reconciled USD accounting. Requires report-orders-ledger-v1.sql.
-- Operator only writes; Render reads one aggregate row. No receipt creation or payout.
BEGIN;
CREATE TABLE owner_finance.report_reconciliations (
 receipt_id bigint PRIMARY KEY REFERENCES commercial.report_orders(receipt_id),
 expense_cents bigint NOT NULL CHECK(expense_cents>=0),
 tax_cents bigint NOT NULL CHECK(tax_cents>=0),
 evidence_ref text NOT NULL CHECK(evidence_ref=trim(evidence_ref) AND length(evidence_ref) BETWEEN 8 AND 500),
 reconciled_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON owner_finance.report_reconciliations FROM PUBLIC, owner_finance_reader, production_manual_order_worker, production_identity_worker;
CREATE VIEW owner_finance.report_summary WITH (security_barrier=true) AS
 SELECT count(*) FILTER (WHERE o.receipt_id IS NULL) AS unpaid_count,
        count(*) FILTER (WHERE o.receipt_id IS NOT NULL) AS linked_count,
        count(r.receipt_id) AS settled_count,
        COALESCE(sum(r.amount_atomic),0) AS gross_cents,
        count(c.receipt_id) AS reconciled_count,
        COALESCE(sum(c.expense_cents),0) AS expense_cents,
        COALESCE(sum(c.tax_cents),0) AS tax_cents
 FROM commercial.report_orders o
 LEFT JOIN owner_finance.receipts r ON r.receipt_id=o.receipt_id
  AND o.live_payment_approved AND r.currency='USD' AND r.decimals=2
  AND r.purpose='revenue' AND r.amount_atomic=o.amount_cents
  AND r.channel IN ('bank_transfer','licensed_payment_provider')
 LEFT JOIN owner_finance.report_reconciliations c ON c.receipt_id=r.receipt_id;
REVOKE ALL ON owner_finance.report_summary FROM PUBLIC, production_manual_order_worker, production_identity_worker;
GRANT SELECT ON owner_finance.report_summary TO owner_finance_reader;
COMMIT;
