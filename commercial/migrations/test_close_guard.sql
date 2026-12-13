BEGIN;
DO $test$
DECLARE uid uuid; iid uuid; pid uuid;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO uid;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(uid,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO iid;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','guard:test',999,'USD') RETURNING id INTO pid;
 BEGIN
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2026-01-01Z','2026-02-01Z','[)'),999);
 RAISE EXCEPTION 'Close incorrectly allowed' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Financial reconciliation unresolved' THEN RAISE; END IF;
 END;
 PERFORM commercial.activate_test_payment(pid);
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2026-01-01Z','2026-02-01Z','[)'),999);
END $test$;
ROLLBACK;
