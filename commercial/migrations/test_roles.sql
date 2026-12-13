DO $$
BEGIN
 IF NOT has_table_privilege('commercial_test_auditor','commercial.test_audit_events','SELECT') THEN RAISE EXCEPTION 'Auditor cannot read audit'; END IF;
 IF has_table_privilege('commercial_test_operator','commercial.test_audit_events','SELECT') THEN RAISE EXCEPTION 'Operator can read audit'; END IF;
 IF has_table_privilege('commercial_test_operator','commercial.test_ledger','INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege('commercial_test_auditor','commercial.test_ledger','INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Unexpected ledger write privilege'; END IF;
 IF has_function_privilege('commercial_test_operator','commercial.activate_test_payment(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected activation privilege'; END IF;
END $$;
