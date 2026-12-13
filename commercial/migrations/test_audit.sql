BEGIN;
INSERT INTO commercial.test_ledger(kind,amount_cents,reference) VALUES('expense',200,'audit:test');
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM commercial.test_audit_events a JOIN commercial.test_ledger l ON l.id=a.object_id WHERE l.reference='audit:test' AND a.event_type='journal_insert' AND a.database_actor=session_user) THEN RAISE EXCEPTION 'Audit missing'; END IF;
 BEGIN
 DELETE FROM commercial.test_audit_events;
 RAISE EXCEPTION 'Audit deletion accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN
 UPDATE commercial.test_audit_events SET event_type='period_close';
 RAISE EXCEPTION 'Audit modification accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
ROLLBACK;
