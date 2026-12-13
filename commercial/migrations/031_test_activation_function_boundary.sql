BEGIN;
ALTER FUNCTION commercial.activate_test_payment(uuid) SECURITY DEFINER;
REVOKE ALL ON FUNCTION commercial.activate_test_payment(uuid) FROM PUBLIC;
COMMIT;
