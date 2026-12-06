BEGIN;
CREATE ROLE commercial_test_nonce_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE commercial_test_nonce_cleanup NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA commercial TO commercial_test_nonce_runtime,commercial_test_nonce_cleanup;
GRANT SELECT (nonce_hash,browser_hash,created_at,expires_at,consumed_at),
 INSERT (nonce_hash,browser_hash,created_at,expires_at),
 UPDATE (consumed_at)
 ON commercial.test_google_nonces TO commercial_test_nonce_runtime;
CREATE INDEX test_google_nonces_expiry_idx ON commercial.test_google_nonces(expires_at);
CREATE FUNCTION commercial.cleanup_test_google_nonces() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE removed bigint;
BEGIN
 DELETE FROM commercial.test_google_nonces WHERE expires_at<=clock_timestamp();
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN removed;
END;
$$;
REVOKE ALL ON FUNCTION commercial.cleanup_test_google_nonces() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.cleanup_test_google_nonces() TO commercial_test_nonce_cleanup;
COMMIT;
