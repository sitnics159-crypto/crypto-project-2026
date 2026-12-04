BEGIN;
-- NOT VALID preserves legacy rows but enforces the constraint on new writes.
ALTER TABLE commercial.test_payments ADD CONSTRAINT test_payment_identity_required CHECK (external_payment_id IS NOT NULL) NOT VALID;
CREATE VIEW commercial.test_payment_identity_reconciliation AS
 SELECT id AS payment_id, invoice_id, provider, external_event_id, recorded_at
 FROM commercial.test_payments WHERE external_payment_id IS NULL;
REVOKE ALL ON commercial.test_payment_identity_reconciliation FROM PUBLIC;
GRANT SELECT ON commercial.test_payment_identity_reconciliation TO commercial_test_auditor;
-- Validate only after authoritative provider reconciliation of every legacy row.
-- Do not apply to production before ingestion and integration tests are updated.
COMMIT;
