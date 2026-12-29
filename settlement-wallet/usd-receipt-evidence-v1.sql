-- DRAFT ONLY. Do not run in production without migration and role review.
-- These rows are signed evidence awaiting review, NOT available or spendable USD.
BEGIN;
CREATE TABLE personal_wallet.usd_receipt_evidence (
 reconciliation_key text PRIMARY KEY CHECK (reconciliation_key ~ '^[0-9a-f]{64}$'),
 owner_id text NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 255),
 attestation_digest text NOT NULL CHECK (attestation_digest ~ '^[0-9a-f]{64}$'),
 amount_minor numeric(14,0) NOT NULL CHECK (amount_minor > 0),
 settled_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usd_receipt_evidence_owner_idx ON personal_wallet.usd_receipt_evidence(owner_id);
REVOKE ALL ON personal_wallet.usd_receipt_evidence FROM PUBLIC;
-- No runtime grants. Review dedicated least-privilege SELECT/INSERT role separately.
COMMIT;
