BEGIN;
ALTER TABLE commercial.test_approval_challenges ADD COLUMN key_id uuid;
ALTER TABLE commercial.test_approval_challenges ADD FOREIGN KEY(key_id,reviewer) REFERENCES commercial.test_public_keys(id,reviewer);
GRANT INSERT(key_id) ON commercial.test_approval_challenges TO commercial_test_auth_verifier;
CREATE OR REPLACE FUNCTION commercial.approve_test_profit_once(p_period tstzrange,p_challenge uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $once$
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Read committed required'; END IF;
 IF NOT pg_has_role(session_user,'commercial_test_reviewer','MEMBER') OR pg_has_role(session_user,'commercial_test_preparer','MEMBER') OR pg_has_role(session_user,'commercial_test_auth_verifier','MEMBER') THEN RAISE EXCEPTION 'Independent reviewer required'; END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 UPDATE commercial.test_approval_challenges c SET consumed_at=clock_timestamp()
 WHERE c.id=p_challenge AND c.period=p_period AND c.reviewer=session_user AND c.consumed_at IS NULL
 AND c.verified_at BETWEEN clock_timestamp()-interval '5 minutes' AND clock_timestamp()
 AND EXISTS(SELECT 1 FROM commercial.test_active_public_keys k WHERE k.id=c.key_id AND k.reviewer=c.reviewer AND k.registered_at<=c.verified_at);
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid or consumed approval challenge'; END IF;
 PERFORM commercial.approve_test_profit(p_period);
END $once$;
COMMIT;
