BEGIN;

CREATE TABLE personal_wallet.fiat_usd_owner_keys (
    owner_id TEXT PRIMARY KEY,
    public_key JSONB NOT NULL,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_at TIMESTAMPTZ,
    CHECK (jsonb_typeof(public_key) = 'object'),
    CHECK (NOT (public_key ? 'd'))
);

CREATE TABLE personal_wallet.fiat_usd_consumed_challenges (
    challenge_digest TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES
        personal_wallet.fiat_usd_owner_keys(owner_id),
    consumed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (challenge_digest ~ '^[0-9a-f]{64}$')
);

GRANT SELECT, INSERT, UPDATE
ON personal_wallet.fiat_usd_owner_keys
TO personal_wallet_app;

GRANT SELECT, INSERT
ON personal_wallet.fiat_usd_consumed_challenges
TO personal_wallet_app;

COMMIT;
