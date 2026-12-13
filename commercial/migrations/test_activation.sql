BEGIN;
DO $$
DECLARE uid uuid; iid uuid; pid uuid; sid uuid; other uuid;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO uid;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(uid,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO iid;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','under',998,'USD') RETURNING id INTO other;
 BEGIN
 PERFORM commercial.activate_test_payment(other);
 RAISE EXCEPTION 'Underpayment accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Sandbox payment not eligible' THEN RAISE; END IF;
 END;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','over',1000,'USD') RETURNING id INTO other;
 BEGIN
 PERFORM commercial.activate_test_payment(other);
 RAISE EXCEPTION 'Overpayment accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Sandbox payment not eligible' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=uid) OR EXISTS(SELECT 1 FROM commercial.test_activations WHERE invoice_id=iid) THEN RAISE EXCEPTION 'Rejected payment created entitlement'; END IF;
 IF (SELECT status FROM commercial.invoices WHERE id=iid) <> 'pending' THEN RAISE EXCEPTION 'Rejected payment changed invoice'; END IF;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','exact',999,'USD') RETURNING id INTO pid;
 sid := commercial.activate_test_payment(pid);
 IF sid IS NULL OR commercial.activate_test_payment(pid) IS DISTINCT FROM sid THEN RAISE EXCEPTION 'Replay mismatch'; END IF;
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','exact',999,'USD');
 RAISE EXCEPTION 'Duplicate event accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','second-event',999,'USD') RETURNING id INTO other;
 BEGIN
 PERFORM commercial.activate_test_payment(other);
 RAISE EXCEPTION 'Second payment activated paid invoice' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Sandbox payment not eligible' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM commercial.subscriptions WHERE user_id=uid) <> 1 THEN RAISE EXCEPTION 'Duplicate subscription'; END IF;
 IF (SELECT status FROM commercial.invoices WHERE id=iid) <> 'paid' THEN RAISE EXCEPTION 'Invoice not paid'; END IF;
END $$;
ROLLBACK;
