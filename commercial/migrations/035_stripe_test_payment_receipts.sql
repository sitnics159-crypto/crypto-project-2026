BEGIN;

CREATE TABLE commercial.stripe_test_payment_receipts (
 invoice_id uuid PRIMARY KEY REFERENCES commercial.checkout_attempts(invoice_id),
 checkout_session_id text NOT NULL UNIQUE REFERENCES commercial.checkout_attempts(stripe_test_session_id),
 stripe_invoice_id text NOT NULL UNIQUE CHECK (stripe_invoice_id ~ '^in_[A-Za-z0-9]+$'),
 invoice_payment_id text NOT NULL UNIQUE CHECK (invoice_payment_id ~ '^inpay_[A-Za-z0-9]+$'),
 payment_intent_id text NOT NULL UNIQUE CHECK (payment_intent_id ~ '^pi_[A-Za-z0-9]+$'),
 event_id text NOT NULL UNIQUE CHECK (event_id ~ '^evt_[A-Za-z0-9]+$'),
 amount_cents integer NOT NULL CHECK (amount_cents > 0),
 currency text NOT NULL CHECK (currency = 'usd'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

REVOKE ALL ON commercial.stripe_test_payment_receipts FROM PUBLIC;
COMMIT;
