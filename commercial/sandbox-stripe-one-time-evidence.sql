-- SANDBOX ONLY: review target branch and use dedicated role before executing.
-- Do not apply to production or share credentials in version control.
BEGIN;
CREATE SCHEMA sandbox_evidence;
REVOKE ALL ON SCHEMA sandbox_evidence FROM PUBLIC;
CREATE TABLE sandbox_evidence.stripe_one_time_receipts(
 event_id text PRIMARY KEY CHECK(event_id ~ '^evt_[A-Za-z0-9]+$'),
 session_id text NOT NULL UNIQUE CHECK(session_id ~ '^cs_test_[A-Za-z0-9]+$'),
 payment_intent_id text NOT NULL UNIQUE CHECK(payment_intent_id ~ '^pi_[A-Za-z0-9]+$'),
 amount_cents integer NOT NULL CHECK(amount_cents=4900),
 currency text NOT NULL CHECK(currency='usd'),
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON sandbox_evidence.stripe_one_time_receipts FROM PUBLIC;
CREATE ROLE stripe_one_time_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA sandbox_evidence TO stripe_one_time_worker;
GRANT SELECT,INSERT ON sandbox_evidence.stripe_one_time_receipts TO stripe_one_time_worker;
COMMIT;
-- Set a securely generated login credential separately on the sandbox branch only.
