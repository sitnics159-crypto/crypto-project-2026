BEGIN;

ALTER TABLE commercial.stripe_test_payment_receipts
 ADD COLUMN stripe_subscription_id text UNIQUE
 CHECK (stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$');

COMMIT;
