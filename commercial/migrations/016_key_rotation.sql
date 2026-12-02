BEGIN;
CREATE FUNCTION commercial.lock_key_lifecycle() RETURNS trigger LANGUAGE plpgsql AS $lock$
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Read committed required'; END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 RETURN NULL;
END $lock$;
CREATE TRIGGER key_register_lock BEFORE INSERT ON commercial.test_public_keys FOR EACH STATEMENT EXECUTE FUNCTION commercial.lock_key_lifecycle();
CREATE TRIGGER key_revoke_lock BEFORE INSERT ON commercial.test_key_revocations FOR EACH STATEMENT EXECUTE FUNCTION commercial.lock_key_lifecycle();
CREATE FUNCTION commercial.rotate_test_key(old_id uuid,new_id uuid,new_der bytea) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,commercial AS $rotate$
DECLARE owner_id text;
BEGIN
 PERFORM pg_advisory_xact_lock(2026,151);
 SELECT reviewer INTO STRICT owner_id FROM commercial.test_public_keys WHERE id=old_id AND NOT EXISTS(SELECT 1 FROM commercial.test_key_revocations WHERE key_id=old_id);
 INSERT INTO commercial.test_public_keys(id,reviewer,public_key_der) VALUES(new_id,owner_id,new_der);
 INSERT INTO commercial.test_key_revocations(key_id,reason) VALUES(old_id,'rotation');
END $rotate$;
REVOKE ALL ON FUNCTION commercial.rotate_test_key(uuid,uuid,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.rotate_test_key(uuid,uuid,bytea) TO commercial_test_key_admin;
COMMIT;
