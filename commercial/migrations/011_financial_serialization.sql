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
COMMIT;
