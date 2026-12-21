-- Draft migration: review application role grants before deployment.
BEGIN;
CREATE SCHEMA IF NOT EXISTS personal_wallet;
REVOKE ALL ON SCHEMA personal_wallet FROM PUBLIC;
CREATE TABLE personal_wallet.addresses (
 owner_id text NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
 asset text NOT NULL CHECK (asset IN ('ETH','TON','BTC')),
 address text NOT NULL CHECK (length(address) BETWEEN 1 AND 256),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (owner_id, asset),
 UNIQUE (owner_id, asset, address)
);
CREATE TABLE personal_wallet.ownership_proofs (
 owner_id text NOT NULL,
 asset text NOT NULL CHECK (asset IN ('ETH','TON')),
 address text NOT NULL,
 challenge_digest text NOT NULL UNIQUE CHECK (challenge_digest ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (owner_id, asset),
 FOREIGN KEY (owner_id, asset, address) REFERENCES personal_wallet.addresses(owner_id, asset, address) ON DELETE CASCADE
);
CREATE TABLE personal_wallet.fiat_snapshots (
 owner_id text NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
 provider text NOT NULL CHECK (provider = 'paypal'),
 currency text NOT NULL CHECK (currency = 'USD'),
 amount numeric(20,2) NOT NULL CHECK (amount >= 0),
 observed_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (owner_id, provider, currency, observed_at)
);
REVOKE ALL ON ALL TABLES IN SCHEMA personal_wallet FROM PUBLIC;
-- No runtime grants until the dedicated application role is reviewed.
-- Snapshots are observations, not a payment ledger or spendable balance.
CREATE TABLE IF NOT EXISTS personal_wallet.consumed_challenges (challenge_digest text PRIMARY KEY CHECK (challenge_digest ~ '^[0-9a-f]{64} consumed_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON personal_wallet.consumed_challenges FROM PUBLIC;
COMMIT;
), consumed_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON personal_wallet.consumed_challenges FROM PUBLIC;
COMMIT;
