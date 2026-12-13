BEGIN;
DO $$
DECLARE uid uuid; iid uuid;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO uid;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(uid,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO iid;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','event-1',999,'USD');
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','event-1',999,'USD');
 RAISE EXCEPTION 'Replay accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','event-2',0,'USD');
 RAISE EXCEPTION 'Zero payment accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'live','event-3',999,'USD');
 RAISE EXCEPTION 'Live provider accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
