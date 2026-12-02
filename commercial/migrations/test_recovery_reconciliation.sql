BEGIN;
DO $test$
DECLARE uid uuid; iid uuid; pid uuid;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO uid;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(uid,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO iid;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','reconcile:test',999,'USD') RETURNING id INTO pid;
 IF NOT EXISTS (SELECT 1 FROM commercial.test_recovery_issues WHERE object_id=pid AND issue='unresolved_payment') THEN RAISE EXCEPTION 'Missing unresolved payment'; END IF;
 PERFORM commercial.activate_test_payment(pid);
 IF EXISTS (SELECT 1 FROM commercial.test_recovery_issues WHERE object_id=pid) THEN RAISE EXCEPTION 'Matched payment flagged'; END IF;
END $test$;
ROLLBACK;
