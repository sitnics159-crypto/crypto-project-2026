BEGIN;
-- Persist the previously verified live privilege correction, without enabling login.
-- Trigger functions are invoked through their triggers, not by application roles.
REVOKE EXECUTE ON FUNCTION commercial.reject_ledger_mutation(), commercial.record_test_revenue() FROM PUBLIC;
COMMIT;
