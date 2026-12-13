BEGIN;
CREATE FUNCTION commercial.lock_test_financial_write() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,commercial AS $lock$
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN
 RAISE EXCEPTION 'Financial writes require read committed isolation';
 END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 RETURN NULL;
END $lock$;
DO $setup$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['users','plans','invoices','subscriptions','test_payments','test_activations','test_ledger','test_period_closes'] LOOP
 EXECUTE format('CREATE TRIGGER financial_write_lock BEFORE INSERT OR UPDATE OR DELETE ON commercial.%I FOR EACH STATEMENT EXECUTE FUNCTION commercial.lock_test_financial_write()',t);
 END LOOP;
END $setup$;
CREATE OR REPLACE FUNCTION commercial.activate_test_payment(p_payment uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, commercial AS $activation$
DECLARE p commercial.test_payments%ROWTYPE; i commercial.invoices%ROWTYPE; sid uuid; t timestamptz;
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Financial writes require read committed isolation'; END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 SELECT * INTO STRICT p FROM commercial.test_payments WHERE id=p_payment FOR UPDATE;
 SELECT * INTO STRICT i FROM commercial.invoices WHERE id=p.invoice_id FOR UPDATE;
 SELECT subscription_id INTO sid FROM commercial.test_activations WHERE payment_id=p_payment;
 IF FOUND THEN RETURN sid; END IF;
 t := clock_timestamp();
 IF i.status <> 'pending' OR i.expires_at <= t OR i.amount_cents <> p.amount_cents
 OR i.currency <> p.currency OR p.provider <> 'sandbox' OR i.plan_id NOT IN ('pro','business') THEN
 RAISE EXCEPTION 'Sandbox payment not eligible';
 END IF;
 -- No renewal or replacement of existing active subscriptions in this prototype.
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at)
 VALUES(i.user_id,i.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.test_activations VALUES(i.id,p.id,sid);
 UPDATE commercial.invoices SET status='paid' WHERE id=i.id;
 RETURN sid;
END $activation$;
COMMIT;
