BEGIN;
LOCK TABLE commercial.test_period_closes IN ACCESS EXCLUSIVE MODE;
ALTER TABLE commercial.test_period_closes ADD COLUMN allocation_policy text NOT NULL DEFAULT '25/25/50' CHECK (allocation_policy IN ('25/25/50','49/51'));
ALTER TABLE commercial.test_period_closes ALTER COLUMN allocation_policy SET DEFAULT '49/51';
ALTER TABLE commercial.test_period_closes ALTER COLUMN owner_cents DROP EXPRESSION, ALTER COLUMN developer_reserve_cents DROP EXPRESSION, ALTER COLUMN development_cents DROP EXPRESSION;
ALTER TABLE commercial.test_period_closes ADD CONSTRAINT allocation_policy_amounts CHECK (
 owner_cents = CASE WHEN allocation_policy='49/51' THEN trunc(greatest(approved_profit_cents,0)::numeric*49/100)::bigint ELSE greatest(approved_profit_cents,0)/4 END
 AND developer_reserve_cents = CASE WHEN allocation_policy='49/51' THEN 0 ELSE greatest(approved_profit_cents,0)/4 END
 AND development_cents = greatest(approved_profit_cents,0)-owner_cents-developer_reserve_cents
);
ALTER TABLE commercial.test_period_closes ALTER COLUMN owner_cents SET NOT NULL, ALTER COLUMN developer_reserve_cents SET NOT NULL, ALTER COLUMN development_cents SET NOT NULL;
CREATE FUNCTION commercial.assign_test_allocation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,commercial AS $allocation$
BEGIN
 IF NEW.allocation_policy IS DISTINCT FROM '49/51' THEN RAISE EXCEPTION 'Legacy allocation policy cannot be used for new closes'; END IF;
 NEW.owner_cents := trunc(greatest(NEW.approved_profit_cents,0)::numeric*49/100)::bigint;
 NEW.developer_reserve_cents := 0;
 NEW.development_cents := greatest(NEW.approved_profit_cents,0)-NEW.owner_cents;
 RETURN NEW;
END $allocation$;
CREATE TRIGGER assign_allocation BEFORE INSERT ON commercial.test_period_closes FOR EACH ROW EXECUTE FUNCTION commercial.assign_test_allocation();
REVOKE ALL ON FUNCTION commercial.assign_test_allocation() FROM PUBLIC;
COMMIT;
