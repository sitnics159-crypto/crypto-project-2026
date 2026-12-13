BEGIN;
CREATE TABLE commercial.test_audit_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 database_actor name NOT NULL DEFAULT session_user,
 event_type text NOT NULL CHECK (event_type IN ('journal_insert','period_close','subscription_activation')),
 object_id uuid NOT NULL
);
CREATE TRIGGER audit_no_mutation BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_audit_events
 FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
CREATE FUNCTION commercial.audit_financial_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
BEGIN
 IF TG_TABLE_NAME='test_ledger' THEN
 INSERT INTO commercial.test_audit_events(event_type,object_id) VALUES('journal_insert',NEW.id);
 ELSIF TG_TABLE_NAME='test_period_closes' THEN
 INSERT INTO commercial.test_audit_events(event_type,object_id) VALUES('period_close',NEW.id);
 ELSIF TG_TABLE_NAME='test_activations' THEN
 INSERT INTO commercial.test_audit_events(event_type,object_id) VALUES('subscription_activation',NEW.subscription_id);
 ELSE RAISE EXCEPTION 'Unexpected audit source';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_journal AFTER INSERT ON commercial.test_ledger FOR EACH ROW EXECUTE FUNCTION commercial.audit_financial_insert();
CREATE TRIGGER audit_close AFTER INSERT ON commercial.test_period_closes FOR EACH ROW EXECUTE FUNCTION commercial.audit_financial_insert();
CREATE TRIGGER audit_activation AFTER INSERT ON commercial.test_activations FOR EACH ROW EXECUTE FUNCTION commercial.audit_financial_insert();
REVOKE ALL ON commercial.test_audit_events FROM PUBLIC;
REVOKE ALL ON FUNCTION commercial.audit_financial_insert() FROM PUBLIC;
COMMIT;
