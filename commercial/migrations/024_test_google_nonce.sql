BEGIN;
CREATE TABLE commercial.test_google_nonces (
 nonce_hash bytea PRIMARY KEY CHECK(octet_length(nonce_hash)=32),
 browser_hash bytea NOT NULL CHECK(octet_length(browser_hash)=32),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
 CHECK(consumed_at IS NULL OR (consumed_at>=created_at AND consumed_at<expires_at))
);
REVOKE ALL ON commercial.test_google_nonces FROM PUBLIC;
COMMIT;
