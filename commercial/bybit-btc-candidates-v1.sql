-- Preparation only: apply on an isolated branch first. Explicit production approval required.
-- No payment or revenue entries are inserted; no existing finance constraints are loosened.
BEGIN;
CREATE TABLE owner_finance.bybit_btc_candidates (
 deposit_id text PRIMARY KEY CHECK (deposit_id ~ '^[0-9]{1,40}$'),
 txid text NOT NULL CHECK (txid ~ '^[0-9a-f]{64}$'),
 tx_index bigint NOT NULL CHECK (tx_index BETWEEN 0 AND 4294967295),
 recipient text NOT NULL CHECK (recipient ~ '^1[1-9A-HJ-NP-Za-km-z]{25,34}$'),
 amount_atomic numeric(16,0) NOT NULL CHECK (amount_atomic BETWEEN 1 AND 2100000000000000),
 received_at timestamptz NOT NULL,
 last_checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (last_checked_at >= received_at),
 UNIQUE (txid,tx_index)
);
COMMENT ON TABLE owner_finance.bybit_btc_candidates IS 'Unclassified candidate deposits only. Not financial receipts or proof of ownership; fresh exchange verification and order match required before settlement.';
REVOKE ALL ON TABLE owner_finance.bybit_btc_candidates FROM PUBLIC;
COMMIT;
