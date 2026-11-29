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
CREATE ROLE fixture_recovery_verifier LOGIN;
GRANT commercial_test_recovery_verifier TO fixture_recovery_verifier;
SET SESSION AUTHORIZATION fixture_recovery_verifier;
SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id;
SELECT checkpoint_sequence FROM commercial.test_recovery_gate WHERE singleton;
SELECT commercial.block_test_finance();
DO $permissions$
BEGIN
 IF NOT commercial.set_test_recovery_gate(4,ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id)) THEN RAISE EXCEPTION 'Verifier cannot reopen'; END IF;
 IF has_table_privilege(current_user,'commercial.test_recovery_gate','UPDATE') OR has_table_privilege(current_user,'commercial.test_key_revocations','INSERT') OR has_table_privilege(current_user,'commercial.test_ledger','INSERT') OR has_table_privilege(current_user,'commercial.test_profit_approvals','INSERT') OR has_table_privilege(current_user,'commercial.test_period_closes','INSERT') OR has_table_privilege(current_user,'commercial.test_activations','INSERT') THEN RAISE EXCEPTION 'Excessive recovery privileges'; END IF;
 BEGIN
 UPDATE commercial.test_recovery_gate SET verified_until='infinity';
 RAISE EXCEPTION 'Direct update allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $permissions$;
RESET SESSION AUTHORIZATION;
DO $restore$
BEGIN
 UPDATE commercial.test_recovery_gate SET server_started_at=pg_postmaster_start_time()-interval '1 day',verified_until=clock_timestamp()+interval '5 minutes';
 BEGIN
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2091-01-01T00:00Z','2091-02-01T00:00Z','[)'),0);
 RAISE EXCEPTION 'Stale lease accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Financial recovery gate closed' THEN RAISE; END IF;
 END;
 DELETE FROM commercial.test_recovery_gate;
 BEGIN
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2091-01-01T00:00Z','2091-02-01T00:00Z','[)'),0);
 RAISE EXCEPTION 'Missing lease accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Financial recovery gate closed' THEN RAISE; END IF;
 END;
END $restore$;
ROLLBACK;
