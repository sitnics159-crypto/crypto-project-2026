BEGIN;
INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2026-11-01T00:00Z','2026-12-01T00:00Z','[)'),10003);
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM commercial.test_period_closes WHERE owner_cents=2500 AND developer_reserve_cents=2500 AND development_cents=5003) THEN RAISE EXCEPTION 'Allocation mismatch'; END IF;
 BEGIN
 INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2026-11-15T00:00Z','2026-12-15T00:00Z','[)'),100);
 RAISE EXCEPTION 'Overlap accepted';
 EXCEPTION WHEN exclusion_violation THEN NULL; END;
END $$;
INSERT INTO commercial.test_period_closes(period,approved_profit_cents) VALUES(tstzrange('2026-12-01T00:00Z','2027-01-01T00:00Z','[)'),-100);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM commercial.test_period_closes WHERE approved_profit_cents=-100 AND owner_cents=0 AND developer_reserve_cents=0 AND development_cents=0) THEN RAISE EXCEPTION 'Loss allocation mismatch'; END IF;
END $$;
ROLLBACK;
