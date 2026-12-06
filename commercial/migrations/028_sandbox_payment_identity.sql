-- Sandbox only. Existing external_event_id identifies an event, not a payment.
-- Nullable for legacy rows; new verified payment ingestion must supply the canonical ID.
BEGIN;
ALTER TABLE commercial.test_payments
 ADD COLUMN external_payment_id text,
 ADD CONSTRAINT test_payment_identity_format CHECK (
   external_payment_id IS NULL OR (length(external_payment_id) BETWEEN 1 AND 200
   AND external_payment_id = btrim(external_payment_id))
 ),
 ADD CONSTRAINT test_payment_identity_unique UNIQUE (provider, external_payment_id);
-- Legacy rows are deliberately not backfilled from event IDs: events and payments differ.
-- A separate verified reconciliation and ingestion rollout is required before NOT NULL.
COMMIT;
