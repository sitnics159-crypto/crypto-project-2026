BEGIN;

ALTER TABLE commercial.checkout_attempts
 ADD COLUMN stripe_test_session_id text,
 ADD CONSTRAINT checkout_attempts_stripe_test_session_format CHECK (
  stripe_test_session_id IS NULL
  OR (provider = 'stripe' AND stripe_test_session_id ~ '^cs_test_[A-Za-z0-9]+$')
 ),
 ADD CONSTRAINT checkout_attempts_stripe_test_session_unique UNIQUE (stripe_test_session_id);

COMMIT;
