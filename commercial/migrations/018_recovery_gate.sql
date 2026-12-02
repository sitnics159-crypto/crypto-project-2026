BEGIN;
CREATE ROLE commercial_test_recovery_verifier NOLOGIN;
GRANT USAGE ON SCHEMA commercial TO commercial_test_recovery_verifier;
CREATE UNLOGGED TABLE commercial.test_recovery_gate (
 singleton boolean PRIMARY KEY CHECK(singleton),
 verified_until timestamptz NOT NULL DEFAULT '-infinity',
 checkpoint_sequence bigint NOT NULL DEFAULT 0 CHECK(checkpoint_sequence>=0),
 server_started_at timestamptz NOT NULL DEFAULT pg_postmaster_start_time()
);
INSERT INTO commercial.test_recovery_gate(singleton) VALUES(true);
REVOKE ALL ON commercial.test_recovery_gate FROM PUBLIC;
CREATE FUNCTION commercial.set_test_recovery_gate(p_sequence bigint,p_revoked uuid[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $gate$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Read committed required'; END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 IF p_sequence IS NULL OR p_revoked IS NULL OR array_position(p_revoked,NULL) IS NOT NULL OR p_sequence<0 OR
 p_sequence<(SELECT checkpoint_sequence FROM commercial.test_recovery_gate WHERE singleton)
 OR p_revoked IS DISTINCT FROM ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id)
 THEN
 UPDATE commercial.test_recovery_gate SET verified_until='-infinity' WHERE singleton;
 RETURN false;
 END IF;
 INSERT INTO commercial.test_recovery_gate(singleton,checkpoint_sequence,verified_until) VALUES(true,p_sequence,clock_timestamp()+interval '5 minutes') ON CONFLICT(singleton) DO UPDATE SET checkpoint_sequence=EXCLUDED.checkpoint_sequence,verified_until=EXCLUDED.verified_until,server_started_at=pg_postmaster_start_time();
 RETURN true;
END $gate$;
CREATE FUNCTION commercial.block_test_finance() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $block$
BEGIN
 PERFORM pg_advisory_xact_lock(2026,151);
 UPDATE commercial.test_recovery_gate SET verified_until='-infinity' WHERE singleton;
END $block$;
CREATE FUNCTION commercial.require_test_recovery_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $guard$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Read committed required'; END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 IF NOT EXISTS(SELECT 1 FROM commercial.test_recovery_gate WHERE singleton AND verified_until>clock_timestamp() AND server_started_at=pg_postmaster_start_time()) THEN RAISE EXCEPTION 'Financial recovery gate closed'; END IF;
 RETURN NULL;
END $guard$;
REVOKE ALL ON FUNCTION commercial.set_test_recovery_gate(bigint,uuid[]),commercial.block_test_finance(),commercial.require_test_recovery_gate() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.set_test_recovery_gate(bigint,uuid[]),commercial.block_test_finance() TO commercial_test_recovery_verifier;
CREATE TRIGGER recovery_gate BEFORE INSERT ON commercial.test_profit_approvals FOR EACH STATEMENT EXECUTE FUNCTION commercial.require_test_recovery_gate();
CREATE TRIGGER recovery_gate BEFORE INSERT ON commercial.test_period_closes FOR EACH STATEMENT EXECUTE FUNCTION commercial.require_test_recovery_gate();
CREATE TRIGGER recovery_gate BEFORE INSERT ON commercial.test_activations FOR EACH STATEMENT EXECUTE FUNCTION commercial.require_test_recovery_gate();
CREATE FUNCTION commercial.invalidate_test_gate_on_revocation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $invalidate$
BEGIN
 PERFORM commercial.block_test_finance();
 RETURN NULL;
END $invalidate$;
REVOKE ALL ON FUNCTION commercial.invalidate_test_gate_on_revocation() FROM PUBLIC;
CREATE TRIGGER invalidate_recovery_gate AFTER INSERT ON commercial.test_key_revocations FOR EACH STATEMENT EXECUTE FUNCTION commercial.invalidate_test_gate_on_revocation();
GRANT SELECT(key_id) ON commercial.test_key_revocations TO commercial_test_recovery_verifier;
GRANT SELECT(singleton,checkpoint_sequence) ON commercial.test_recovery_gate TO commercial_test_recovery_verifier;
COMMIT;
