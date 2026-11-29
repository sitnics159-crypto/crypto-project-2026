BEGIN;
CREATE TABLE commercial.test_period_closes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 period tstzrange NOT NULL CHECK (NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period) AND lower_inc(period) AND NOT upper_inc(period)),
 approved_profit_cents bigint NOT NULL,
 owner_cents bigint GENERATED ALWAYS AS (greatest(approved_profit_cents,0)/4) STORED,
 developer_reserve_cents bigint GENERATED ALWAYS AS (greatest(approved_profit_cents,0)/4) STORED,
 development_cents bigint GENERATED ALWAYS AS (greatest(approved_profit_cents,0)-2*(greatest(approved_profit_cents,0)/4)) STORED,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 EXCLUDE USING gist (period WITH &&)
);
CREATE TRIGGER closes_no_mutation BEFORE UPDATE OR DELETE OR TRUNCATE ON commercial.test_period_closes
 FOR EACH STATEMENT EXECUTE FUNCTION commercial.reject_ledger_mutation();
REVOKE ALL ON commercial.test_period_closes FROM PUBLIC;
COMMIT;
