BEGIN;
CREATE ROLE commercial_test_session_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA commercial TO commercial_test_session_runtime;
GRANT SELECT (token_hash,user_id,created_at,expires_at,revoked_at),
      INSERT (token_hash,user_id,expires_at),
      UPDATE (revoked_at)
ON commercial.test_customer_sessions TO commercial_test_session_runtime;
GRANT SELECT (user_id,plan_id,status,starts_at,ends_at)
ON commercial.test_launch_subscriptions TO commercial_test_session_runtime;
COMMIT;
