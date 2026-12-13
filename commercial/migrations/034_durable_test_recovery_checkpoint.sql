-- Sandbox only. Persist the recovery high-water mark across compute restarts.
-- The existing guard still binds authorization to pg_postmaster_start_time().
-- Never recreate a missing checkpoint with a guessed sequence.
BEGIN;
DO $check$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM commercial.test_recovery_gate WHERE singleton) THEN
 RAISE EXCEPTION 'Missing recovery checkpoint: authoritative reconciliation required';
 END IF;
END $check$;
SELECT commercial.block_test_finance();
ALTER TABLE commercial.test_recovery_gate SET LOGGED;
COMMIT;
