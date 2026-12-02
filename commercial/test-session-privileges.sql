BEGIN;
INSERT INTO commercial.users DEFAULT VALUES;
SELECT id AS fixture_user FROM commercial.users ORDER BY id LIMIT 1 \gset
SET LOCAL ROLE commercial_test_session_runtime;
INSERT INTO commercial.test_customer_sessions(token_hash,user_id,expires_at)
VALUES(decode(repeat('ef',32),'hex'), :'fixture_user',now()+interval '1 hour');
SELECT token_hash,expires_at FROM commercial.test_customer_sessions WHERE token_hash=decode(repeat('ef',32),'hex');
UPDATE commercial.test_customer_sessions SET revoked_at=now() WHERE token_hash=decode(repeat('ef',32),'hex');
SELECT user_id,plan_id,status,starts_at,ends_at FROM commercial.test_launch_subscriptions LIMIT 1;
DO $test$
DECLARE t record;
BEGIN
  BEGIN
    DELETE FROM commercial.test_customer_sessions;
    RAISE EXCEPTION 'Session deletion permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE commercial.test_customer_sessions SET expires_at=now()+interval '2 hours';
    RAISE EXCEPTION 'Session extension permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE commercial.test_launch_subscriptions SET status='active';
    RAISE EXCEPTION 'Subscription modification permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOR t IN SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='commercial' AND tablename NOT IN ('test_customer_sessions','test_launch_subscriptions') LOOP
    IF has_table_privilege(current_user,format('commercial.%I',t.tablename),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR has_any_column_privilege(current_user,format('commercial.%I',t.tablename),'SELECT,INSERT,UPDATE,REFERENCES') THEN
      RAISE EXCEPTION 'Unexpected access to %',t.tablename;
    END IF;
  END LOOP;
END $test$;
RESET ROLE;
ROLLBACK;
