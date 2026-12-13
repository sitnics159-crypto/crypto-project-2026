BEGIN;
CREATE ROLE commercial_test_preparer NOLOGIN;
CREATE ROLE commercial_test_reviewer NOLOGIN;
GRANT USAGE ON SCHEMA commercial TO commercial_test_preparer,commercial_test_reviewer;
CREATE TABLE commercial.test_profit_proposals (
 period tstzrange PRIMARY KEY,
 revenue_cents bigint NOT NULL CHECK(revenue_cents>=0),
 expense_cents bigint NOT NULL CHECK(expense_cents>=0),
 tax_cents bigint NOT NULL CHECK(tax_cents>=0),
 prepared_by text NOT NULL DEFAULT session_user CHECK(prepared_by=session_user)
);
CREATE TRIGGER proposal_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_profit_proposals FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
REVOKE ALL ON commercial.test_profit_proposals FROM PUBLIC;
GRANT INSERT(period,revenue_cents,expense_cents,tax_cents),SELECT ON commercial.test_profit_proposals TO commercial_test_preparer;
GRANT SELECT ON commercial.test_profit_proposals TO commercial_test_reviewer;
CREATE FUNCTION commercial.approve_test_profit(p_period tstzrange) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $approve$
DECLARE p commercial.test_profit_proposals%ROWTYPE;
BEGIN
 IF NOT pg_has_role(session_user,'commercial_test_reviewer','MEMBER') OR pg_has_role(session_user,'commercial_test_preparer','MEMBER') THEN RAISE EXCEPTION 'Independent reviewer required'; END IF;
 SELECT * INTO STRICT p FROM commercial.test_profit_proposals WHERE period=p_period;
 IF p.prepared_by=session_user THEN RAISE EXCEPTION 'Self approval forbidden'; END IF;
 INSERT INTO commercial.test_profit_approvals(period,revenue_cents,expense_cents,tax_cents,prepared_by,approved_by)
 VALUES(p.period,p.revenue_cents,p.expense_cents,p.tax_cents,p.prepared_by,session_user);
END $approve$;
REVOKE ALL ON FUNCTION commercial.approve_test_profit(tstzrange) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.approve_test_profit(tstzrange) TO commercial_test_reviewer;
COMMIT;
