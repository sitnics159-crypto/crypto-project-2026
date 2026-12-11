BEGIN;
CREATE SCHEMA IF NOT EXISTS wallet_ownership;
REVOKE ALL ON SCHEMA wallet_ownership FROM PUBLIC;
CREATE TABLE IF NOT EXISTS wallet_ownership.confirmations (
 subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
 network text NOT NULL,
 address text NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(subject,network),
 CHECK ((network='ethereum' AND address='0x1ce523917948e0e617da385d3c3ba9dd21ceb350') OR (network='ton' AND address='0:08fce5af0aaa5f467f0a1591ae7a420091b5b382c3ffbe587fce06d150252efb'))
);
REVOKE ALL ON wallet_ownership.confirmations FROM PUBLIC;
-- Grant USAGE, SELECT, INSERT and UPDATE(verified_at) only to the verified account runtime role before enabling WALLET_REGISTRY_ENABLED.
COMMIT;
