-- Draft migration for Crypto Wallet 2026 BTC ownership.
-- Requires explicit production authorization.
BEGIN;

CREATE TABLE wallet_ownership.bitcoin_confirmations (
    subject text PRIMARY KEY
        CHECK (length(subject) BETWEEN 1 AND 255),
    address text NOT NULL
        CHECK (address ~ '^bc1q[ac-hj-np-z02-9]{38}$'),
    challenge_digest text NOT NULL
        CHECK (challenge_digest ~ '^[0-9a-f]{64}$'),
    verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

REVOKE ALL ON wallet_ownership.bitcoin_confirmations FROM PUBLIC;

COMMIT;
