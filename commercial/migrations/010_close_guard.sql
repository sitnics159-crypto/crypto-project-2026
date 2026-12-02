BEGIN;
CREATE FUNCTION commercial.guard_test_close() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,commercial AS $guard$
BEGIN
 IF EXISTS (SELECT 1 FROM commercial.test_recovery_issues) THEN
 RAISE EXCEPTION 'Financial reconciliation unresolved';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER close_reconciliation_guard BEFORE INSERT ON commercial.test_period_closes FOR EACH ROW EXECUTE FUNCTION commercial.guard_test_close();
REVOKE ALL ON FUNCTION commercial.guard_test_close() FROM PUBLIC;
COMMIT;
