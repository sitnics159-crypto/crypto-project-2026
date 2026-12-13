BEGIN;
CREATE ROLE commercial_test_key_admin NOLOGIN;
GRANT USAGE ON SCHEMA commercial TO commercial_test_key_admin;
CREATE TABLE commercial.test_public_keys (
 id uuid PRIMARY KEY,
 reviewer text NOT NULL CHECK(length(reviewer)>0),
 public_key_der bytea NOT NULL UNIQUE CHECK(octet_length(public_key_der)=44 AND substring(public_key_der FROM 1 FOR 12)=decode('302a300506032b6570032100','hex')),
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 registered_by text NOT NULL DEFAULT session_user CHECK(registered_by=session_user),
 UNIQUE(id,reviewer)
);
CREATE TABLE commercial.test_key_revocations (
 key_id uuid PRIMARY KEY REFERENCES commercial.test_public_keys(id),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_by text NOT NULL DEFAULT session_user CHECK(revoked_by=session_user),
 reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 500)
);
CREATE TRIGGER keys_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_public_keys FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
CREATE TRIGGER revocations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_key_revocations FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
CREATE VIEW commercial.test_active_public_keys AS SELECT k.* FROM commercial.test_public_keys k WHERE NOT EXISTS(SELECT 1 FROM commercial.test_key_revocations r WHERE r.key_id=k.id);
REVOKE ALL ON commercial.test_public_keys,commercial.test_key_revocations,commercial.test_active_public_keys FROM PUBLIC;
GRANT INSERT(id,reviewer,public_key_der),SELECT ON commercial.test_public_keys TO commercial_test_key_admin;
GRANT INSERT(key_id,reason),SELECT ON commercial.test_key_revocations TO commercial_test_key_admin;
GRANT SELECT ON commercial.test_active_public_keys TO commercial_test_auth_verifier;
GRANT SELECT ON commercial.test_public_keys,commercial.test_key_revocations TO commercial_test_auditor;
COMMIT;
