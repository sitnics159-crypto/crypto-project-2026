BEGIN;
DO $test$
DECLARE u uuid; i uuid; p uuid; s uuid; j uuid;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO u;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(u,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO i;
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(i,'sandbox','identity-missing',999,'USD');
 RAISE EXCEPTION 'Missing identity accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM commercial.block_test_finance();
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency) VALUES(i,'sandbox','identity-blocked','payment-blocked',999,'USD') RETURNING id INTO p;
 PERFORM commercial.activate_test_payment(p);
 RAISE EXCEPTION 'Closed gate accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Financial recovery gate closed' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM commercial.test_payments WHERE external_payment_id='payment-blocked') OR EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=u) THEN RAISE EXCEPTION 'Closed gate rollback failed'; END IF;
 IF NOT commercial.set_test_recovery_gate((SELECT checkpoint_sequence FROM commercial.test_recovery_gate WHERE singleton),ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id)) THEN RAISE EXCEPTION 'Fixture gate verification failed'; END IF;
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency) VALUES(i,'sandbox','identity-rollback','payment-rollback',999,'USD') RETURNING id INTO p;
 PERFORM commercial.activate_test_payment(p);
 RAISE EXCEPTION 'Injected failure' USING ERRCODE='P0002';
 EXCEPTION WHEN no_data_found THEN NULL; END;
 IF EXISTS(SELECT 1 FROM commercial.test_payments WHERE external_payment_id='payment-rollback') OR EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=u) OR (SELECT status FROM commercial.invoices WHERE id=i) <> 'pending' THEN RAISE EXCEPTION 'Atomic rollback failed'; END IF;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency) VALUES(i,'sandbox','identity-first','payment-first',999,'USD') RETURNING id INTO p;
 s:=commercial.activate_test_payment(p);
 IF s IS NULL OR commercial.activate_test_payment(p) IS DISTINCT FROM s THEN RAISE EXCEPTION 'Replay failed'; END IF;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(u,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO j;
 BEGIN
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency) VALUES(j,'sandbox','identity-second','payment-first',999,'USD');
 RAISE EXCEPTION 'Duplicate payment accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF (SELECT count(*) FROM commercial.subscriptions WHERE user_id=u)<>1 OR (SELECT status FROM commercial.invoices WHERE id=i)<>'paid' OR (SELECT status FROM commercial.invoices WHERE id=j)<>'pending' THEN RAISE EXCEPTION 'Activation invariant failed'; END IF;
END $test$;
ROLLBACK;
