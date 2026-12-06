BEGIN;

LOCK TABLE commercial.stripe_test_renewals IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE commercial.test_ledger
 ADD COLUMN renewal_invoice_id text UNIQUE REFERENCES commercial.stripe_test_renewals(stripe_invoice_id),
 DROP CONSTRAINT test_ledger_check,
 ADD CONSTRAINT test_ledger_source_check CHECK (
  (kind = 'revenue' AND num_nonnulls(payment_id, renewal_invoice_id) = 1) OR
  (kind = 'expense' AND num_nonnulls(payment_id, renewal_invoice_id) = 0)
 );

CREATE FUNCTION commercial.record_stripe_test_renewal_revenue() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, commercial AS $func$
 BEGIN
  INSERT INTO commercial.test_ledger(kind, amount_cents, currency, renewal_invoice_id, reference)
  VALUES ('revenue', NEW.amount_cents, upper(NEW.currency), NEW.stripe_invoice_id, 'stripe_renewal:' || NEW.stripe_invoice_id);
  RETURN NEW;
 END
 $func$;

REVOKE ALL ON FUNCTION commercial.record_stripe_test_renewal_revenue() FROM PUBLIC;

CREATE TRIGGER stripe_test_renewal_revenue AFTER INSERT ON commercial.stripe_test_renewals
 FOR EACH ROW EXECUTE FUNCTION commercial.record_stripe_test_renewal_revenue();

INSERT INTO commercial.test_ledger(kind, amount_cents, currency, renewal_invoice_id, reference)
 SELECT 'revenue', amount_cents, upper(currency), stripe_invoice_id, 'stripe_renewal:' || stripe_invoice_id
 FROM commercial.stripe_test_renewals;

COMMIT;
