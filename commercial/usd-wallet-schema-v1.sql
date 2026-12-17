-- Draft foundation only: no custody, balances, payment execution or revenue.
-- Apply only after isolated tests and explicit production authorization.
BEGIN;
CREATE SCHEMA usd_wallet;
REVOKE ALL ON SCHEMA usd_wallet FROM PUBLIC;
CREATE TABLE usd_wallet.providers (
  provider_key text PRIMARY KEY CHECK (provider_key ~ '^[a-z][a-z0-9_-]{1,63}$'),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE usd_wallet.accounts (
  user_id uuid NOT NULL REFERENCES commercial.users(id),
  provider_key text NOT NULL REFERENCES usd_wallet.providers(provider_key),
  external_account_ref text NOT NULL CHECK (length(trim(external_account_ref)) BETWEEN 1 AND 256),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider_key, currency),
  UNIQUE (provider_key, external_account_ref)
);
-- Evidence-backed observations only; ingestion must be independently verified.
CREATE TABLE usd_wallet.payment_events (
 provider_key text NOT NULL REFERENCES usd_wallet.providers(provider_key),
 event_ref text NOT NULL CHECK (length(trim(event_ref)) BETWEEN 1 AND 256),
 external_account_ref text NOT NULL,
 evidence_ref text NOT NULL CHECK (length(trim(evidence_ref)) BETWEEN 1 AND 512),
 verified_at timestamptz NOT NULL,
 PRIMARY KEY (provider_key,event_ref),
 UNIQUE (provider_key,event_ref,external_account_ref),
 FOREIGN KEY (provider_key,external_account_ref) REFERENCES usd_wallet.accounts(provider_key,external_account_ref)
);
CREATE TABLE usd_wallet.balances (
 provider_key text NOT NULL,
 event_ref text NOT NULL,
 external_account_ref text NOT NULL,
 observed_at timestamptz NOT NULL,
 available_cents bigint NOT NULL CHECK (available_cents >= 0),
 PRIMARY KEY (provider_key,event_ref),
 FOREIGN KEY (provider_key,event_ref,external_account_ref) REFERENCES usd_wallet.payment_events(provider_key,event_ref,external_account_ref)
);
CREATE TABLE usd_wallet.transactions (
 provider_key text NOT NULL,
 event_ref text NOT NULL,
 external_account_ref text NOT NULL,
 external_transaction_ref text NOT NULL CHECK (length(trim(external_transaction_ref)) BETWEEN 1 AND 256),
 direction text NOT NULL CHECK (direction IN ('credit','debit')),
 amount_cents bigint NOT NULL CHECK (amount_cents > 0),
 occurred_at timestamptz NOT NULL,
 PRIMARY KEY (provider_key,event_ref),
 UNIQUE (provider_key,external_transaction_ref),
 FOREIGN KEY (provider_key,event_ref,external_account_ref) REFERENCES usd_wallet.payment_events(provider_key,event_ref,external_account_ref)
);
-- No application grants: provider verification and ingestion are not implemented.
REVOKE ALL ON ALL TABLES IN SCHEMA usd_wallet FROM PUBLIC;
COMMENT ON SCHEMA usd_wallet IS 'Restricted provider account metadata only; not a monetary ledger or custody service.';
COMMENT ON TABLE usd_wallet.accounts IS 'External account references only; no proof of funds, no payment authorization.';
COMMIT;
