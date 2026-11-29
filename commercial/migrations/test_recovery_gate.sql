BEGIN;
DO $test$
DECLARE p tstzrange := tstzrange('2090-01-01T00:00Z','2090-02-01T00:00Z','[)');
BEGIN
 BEGIN
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(p,0);
 RAISE EXCEPTION 'Closed gate accepted write' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Financial recovery gate closed' THEN RAISE; END IF;
 END;
 IF NOT commercial.set_test_recovery_gate(1,ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id)) THEN RAISE EXCEPTION 'Initial opening failed'; END IF;
 IF commercial.set_test_recovery_gate(2,ARRAY['00000000-0000-4000-8000-000000000099']::uuid[]) THEN RAISE EXCEPTION 'Mismatched checkpoint accepted'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.test_recovery_gate WHERE verified_until>clock_timestamp()) THEN RAISE EXCEPTION 'Mismatch did not close gate'; END IF;
 IF NOT commercial.set_test_recovery_gate(2,ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id)) THEN RAISE EXCEPTION 'Reopening failed'; END IF;
 INSERT INTO commercial.test_profit_approvals(period,revenue_cents,expense_cents,tax_cents,prepared_by,approved_by) VALUES(p,0,0,0,'test-preparer','test-reviewer');
 PERFORM commercial.block_test_finance();
 BEGIN
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(p,0);
 RAISE EXCEPTION 'Emergency stop bypassed' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Financial recovery gate closed' THEN RAISE; END IF;
 END;
 PERFORM commercial.set_test_recovery_gate(3,ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id));
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(p,0);
 IF NOT EXISTS(SELECT 1 FROM commercial.test_period_closes WHERE period=p) THEN RAISE EXCEPTION 'Reopening failed'; END IF;
END $test$;
ROLLBACK;
