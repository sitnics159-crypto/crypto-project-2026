BEGIN;
CREATE ROLE commercial_test_operator NOLOGIN;
CREATE ROLE commercial_test_auditor NOLOGIN;
REVOKE ALL ON SCHEMA commercial FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO commercial_test_operator,commercial_test_auditor;
GRANT SELECT ON commercial.plans,commercial.test_financial_summary,commercial.test_reconciliation TO commercial_test_operator;
GRANT SELECT ON commercial.test_ledger,commercial.test_audit_events,commercial.test_period_closes,commercial.test_financial_summary,commercial.test_reconciliation TO commercial_test_auditor;
COMMIT;
