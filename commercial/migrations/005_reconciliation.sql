BEGIN;
CREATE VIEW commercial.test_reconciliation AS
 SELECT a.payment_id, a.invoice_id, p.amount_cents AS payment_cents,
 i.amount_cents AS invoice_cents, l.amount_cents AS journal_cents,
 CASE WHEN l.id IS NULL OR p.invoice_id IS DISTINCT FROM a.invoice_id
 OR i.status IS DISTINCT FROM 'paid' OR p.amount_cents IS DISTINCT FROM i.amount_cents
 OR l.amount_cents IS DISTINCT FROM p.amount_cents THEN 'mismatch' ELSE 'matched' END AS status
 FROM commercial.test_activations a
 JOIN commercial.test_payments p ON p.id=a.payment_id
 JOIN commercial.invoices i ON i.id=a.invoice_id
 LEFT JOIN commercial.test_ledger l ON l.payment_id=a.payment_id;
REVOKE ALL ON commercial.test_reconciliation FROM PUBLIC;
COMMIT;
