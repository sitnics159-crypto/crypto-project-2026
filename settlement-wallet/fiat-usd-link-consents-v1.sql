BEGIN;

-- Isolated append-only consent evidence. No balances or provider authorizations.
CREATE TABLE personal_wallet.fiat_usd_link_consents (
    challenge TEXT PRIMARY KEY CHECK (challenge ~ '^[A-Za-z0-9_-]{43}$'),
    owner_id TEXT NOT NULL REFERENCES personal_wallet.fiat_usd_owner_keys(owner_id),
    connection_id TEXT NOT NULL CHECK (connection_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    signature TEXT NOT NULL CHECK (signature ~ '^[A-Za-z0-9_-]{86}$'),
    signed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX fiat_usd_link_consents_owner_connection_idx
    ON personal_wallet.fiat_usd_link_consents (owner_id, connection_id, signed_at DESC);
GRANT SELECT, INSERT ON personal_wallet.fiat_usd_link_consents TO personal_wallet_app;

COMMIT;
