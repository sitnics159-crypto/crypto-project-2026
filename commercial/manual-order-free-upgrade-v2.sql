-- Apply only after explicit production migration approval.
-- Free plan is not a paid subscription; retain the paid active guard.
BEGIN;
CREATE OR REPLACE FUNCTION commercial.request_manual_order(p_issuer text,p_subject text,p_plan text)
RETURNS TABLE(id uuid,plan_id text,amount_cents integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE uid uuid; cents integer; oid uuid;
BEGIN
 cents:=CASE p_plan WHEN 'basic' THEN 900 WHEN 'pro' THEN 2900 WHEN 'business' THEN 9900 ELSE NULL END;
 IF cents IS NULL THEN RAISE EXCEPTION 'Invalid plan'; END IF;
 uid:=commercial.bind_verified_production_identity(p_issuer,p_subject);
 PERFORM 1 FROM commercial.users u WHERE u.id=uid FOR UPDATE;
 IF EXISTS(SELECT 1 FROM commercial.subscriptions s WHERE s.user_id=uid AND s.status='active' AND s.plan_id<>'free' AND s.ends_at>now()) THEN RAISE EXCEPTION 'Active subscription'; END IF;
 SELECT o.id INTO oid FROM commercial.manual_orders o WHERE o.user_id=uid AND o.plan_id=p_plan AND o.expires_at>now() AND NOT EXISTS(SELECT 1 FROM commercial.manual_settlements m WHERE m.order_id=o.id) ORDER BY o.created_at DESC LIMIT 1;
 IF oid IS NULL THEN
 INSERT INTO commercial.manual_orders AS o(user_id,plan_id,amount_cents) VALUES(uid,p_plan,cents) RETURNING o.id INTO oid;
 END IF;
 RETURN QUERY SELECT o.id,o.plan_id,o.amount_cents FROM commercial.manual_orders o WHERE o.id=oid;
END $$;
-- CREATE OR REPLACE preserves existing ownership and grants; no new grants.
REVOKE ALL ON FUNCTION commercial.request_manual_order(text,text,text) FROM PUBLIC;
COMMIT;
