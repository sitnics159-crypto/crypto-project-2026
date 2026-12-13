BEGIN;

CREATE TABLE commercial.stripe_test_renewals (
 stripe_invoice_id text PRIMARY KEY CHECK (stripe_invoice_id ~ '^in_[A-Za-z0-9]+$'),
 stripe_subscription_id text NOT NULL REFERENCES commercial.stripe_test_payment_receipts(stripe_subscription_id),
 invoice_payment_id text NOT NULL UNIQUE CHECK (invoice_payment_id ~ '^inpay_[A-Za-z0-9]+$'),
 payment_intent_id text NOT NULL UNIQUE CHECK (payment_intent_id ~ '^pi_[A-Za-z0-9]+$'),
 event_id text NOT NULL UNIQUE CHECK (event_id ~ '^evt_[A-Za-z0-9]+$'),
 amount_cents integer NOT NULL CHECK (amount_cents > 0),
 currency text NOT NULL CHECK (currency = 'usd'),
 period_end timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

REVOKE ALL ON commercial.stripe_test_renewals FROM PUBLIC;
COMMIT;
