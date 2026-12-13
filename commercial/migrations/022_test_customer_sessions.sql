BEGIN;
CREATE TABLE commercial.test_customer_sessions (
 token_hash bytea PRIMARY KEY CHECK(octet_length(token_hash)=32),
 user_id uuid NOT NULL REFERENCES commercial.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at AND expires_at<=created_at+interval '24 hours'),
 revoked_at timestamptz
);
CREATE TABLE commercial.test_launch_subscriptions (
 user_id uuid PRIMARY KEY REFERENCES commercial.users(id),
 plan_id text NOT NULL REFERENCES commercial.launch_catalog(plan_id),
 status text NOT NULL CHECK(status IN ('pending','active','cancelled','expired')),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK(ends_at>starts_at)
);
REVOKE ALL ON commercial.test_customer_sessions,commercial.test_launch_subscriptions FROM PUBLIC;
COMMIT;
