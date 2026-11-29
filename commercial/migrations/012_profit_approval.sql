BEGIN;
CREATE TABLE commercial.test_profit_approvals (
 period tstzrange PRIMARY KEY,
 revenue_cents bigint NOT NULL CHECK(revenue_cents>=0),
 expense_cents bigint NOT NULL CHECK(expense_cents>=0),
 tax_cents bigint NOT NULL CHECK(tax_cents>=0),
 prepared_by text NOT NULL CHECK(length(prepared_by)>0),
 approved_by text NOT NULL CHECK(length(approved_by)>0 AND approved_by<>prepared_by),
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER approval_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_profit_approvals FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
CREATE TRIGGER approval_write_lock BEFORE INSERT ON commercial.test_profit_approvals FOR EACH STATEMENT EXECUTE FUNCTION commercial.lock_test_financial_write();
CREATE FUNCTION commercial.verify_test_close_approval() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,commercial AS $verify$
DECLARE a commercial.test_profit_approvals%ROWTYPE; revenue numeric; expense numeric;
BEGIN
 SELECT * INTO STRICT a FROM commercial.test_profit_approvals WHERE period=NEW.period;
 SELECT coalesce(sum(amount_cents) FILTER(WHERE kind='revenue'),0),coalesce(sum(amount_cents) FILTER(WHERE kind='expense'),0)
 INTO revenue,expense FROM commercial.test_ledger WHERE NEW.period @> recorded_at;
 IF a.revenue_cents<>revenue OR a.expense_cents<>expense OR NEW.approved_profit_cents::numeric<>revenue-expense-a.tax_cents THEN
 RAISE EXCEPTION 'Approved profit does not match ledger';
 END IF;
 RETURN NEW;
END $verify$;
CREATE TRIGGER close_verified_profit BEFORE INSERT ON commercial.test_period_closes FOR EACH ROW EXECUTE FUNCTION commercial.verify_test_close_approval();
REVOKE ALL ON commercial.test_profit_approvals FROM PUBLIC;
GRANT SELECT ON commercial.test_profit_approvals TO commercial_test_auditor;
COMMIT;
