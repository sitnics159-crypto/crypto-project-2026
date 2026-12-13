BEGIN;
ALTER FUNCTION commercial.record_test_revenue() SECURITY DEFINER;
REVOKE ALL ON FUNCTION commercial.record_test_revenue() FROM PUBLIC;
COMMIT;
