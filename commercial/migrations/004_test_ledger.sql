BEGIN;
CREATE TABLE commercial.test_ledger (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('revenue','expense')),
 amount_cents bigint NOT NULL CHECK (amount_cents > 0),
 currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
 payment_id uuid UNIQUE REFERENCES commercial.test_activations(payment_id),
 reference text NOT NULL UNIQUE CHECK (length(reference) BETWEEN 1 AND 200),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((kind='revenue' AND payment_id IS NOT NULL) OR (kind='expense' AND payment_id IS NULL))
);
CREATE FUNCTION commercial.reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Journal is append-only'; END $$;
CREATE TRIGGER ledger_no_mutation BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_ledger
 FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
CREATE FUNCTION commercial.record_test_revenue() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,commercial AS $$
BEGIN
 INSERT INTO commercial.test_ledger(kind,amount_cents,payment_id,reference)
 SELECT 'revenue',amount_cents,id,'payment:'||id::text FROM commercial.test_payments WHERE id=NEW.payment_id;
 RETURN NEW;
END $$;
CREATE TRIGGER activation_revenue AFTER INSERT ON commercial.test_activations FOR EACH ROW EXECUTE FUNCTION commercial.record_test_revenue();
INSERT INTO commercial.test_ledger(kind,amount_cents,payment_id,reference)
 SELECT 'revenue',p.amount_cents,p.id,'payment:'||p.id::text FROM commercial.test_activations a JOIN commercial.test_payments p ON p.id=a.payment_id;
CREATE VIEW commercial.test_financial_summary AS
 SELECT COALESCE(sum(amount_cents) FILTER (WHERE kind='revenue'),0) AS revenue_cents,
 COALESCE(sum(amount_cents) FILTER (WHERE kind='expense'),0) AS expense_cents,
 COALESCE(sum(CASE WHEN kind='revenue' THEN amount_cents ELSE -amount_cents END),0) AS net_cents
 FROM commercial.test_ledger;
REVOKE ALL ON commercial.test_ledger,commercial.test_financial_summary FROM PUBLIC;
COMMIT;
