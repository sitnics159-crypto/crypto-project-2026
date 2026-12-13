BEGIN;
CREATE ROLE commercial_test_auth_verifier NOLOGIN;
GRANT USAGE ON SCHEMA commercial TO commercial_test_auth_verifier;
CREATE TABLE commercial.test_approval_challenges (
 id uuid PRIMARY KEY,
 period tstzrange NOT NULL REFERENCES commercial.test_profit_proposals(period),
 reviewer text NOT NULL,
 verified_at timestamptz NOT NULL,
 consumed_at timestamptz
);
REVOKE ALL ON commercial.test_approval_challenges FROM PUBLIC;
GRANT INSERT(id,period,reviewer,verified_at) ON commercial.test_approval_challenges TO commercial_test_auth_verifier;
CREATE FUNCTION commercial.approve_test_profit_once(p_period tstzrange,p_challenge uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $once$
BEGIN
 IF NOT pg_has_role(session_user,'commercial_test_reviewer','MEMBER') OR pg_has_role(session_user,'commercial_test_preparer','MEMBER') OR pg_has_role(session_user,'commercial_test_auth_verifier','MEMBER') THEN RAISE EXCEPTION 'Independent reviewer required'; END IF;
 PERFORM pg_advisory_xact_lock(2026,151);
 UPDATE commercial.test_approval_challenges SET consumed_at=clock_timestamp()
 WHERE id=p_challenge AND period=p_period AND reviewer=session_user AND consumed_at IS NULL
 AND verified_at BETWEEN clock_timestamp()-interval '5 minutes' AND clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid or consumed approval challenge'; END IF;
 PERFORM commercial.approve_test_profit(p_period);
END $once$;
REVOKE ALL ON FUNCTION commercial.approve_test_profit_once(tstzrange,uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION commercial.approve_test_profit(tstzrange) FROM commercial_test_reviewer;
GRANT EXECUTE ON FUNCTION commercial.approve_test_profit_once(tstzrange,uuid) TO commercial_test_reviewer;
COMMIT;
