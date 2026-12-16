-- Apply only after explicit production migration approval.
-- No settlement is executed by this migration; preserve security invoker and grants.
BEGIN;
CREATE OR REPLACE FUNCTION commercial.settle_manual_order(p_order uuid,p_channel text,p_reference text,p_amount integer,p_paid_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE o commercial.manual_orders%ROWTYPE; existing commercial.manual_settlements%ROWTYPE; sid uuid; t timestamptz;
BEGIN
 SELECT * INTO STRICT o FROM commercial.manual_orders WHERE id=p_order FOR UPDATE;
 SELECT * INTO existing FROM commercial.manual_settlements WHERE order_id=p_order;
 IF FOUND THEN
   IF existing.channel=p_channel AND existing.reference=p_reference AND existing.amount_cents=p_amount AND existing.paid_at=p_paid_at THEN RETURN existing.subscription_id; END IF;
   RAISE EXCEPTION 'Order already settled';
 END IF;
 t:=clock_timestamp();
 IF p_channel IS NULL OR p_channel NOT IN ('bank_transfer','licensed_payment_provider') OR p_reference IS DISTINCT FROM trim(p_reference) THEN RAISE EXCEPTION 'Invalid channel or reference'; END IF;
 IF p_amount IS DISTINCT FROM o.amount_cents OR p_paid_at IS NULL OR p_paid_at<o.created_at OR p_paid_at>least(o.expires_at,t) OR p_reference IS NULL OR length(trim(p_reference)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Invalid payment evidence'; END IF;
 PERFORM 1 FROM commercial.users WHERE id=o.user_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=o.user_id AND status='active' AND plan_id<>'free') THEN RAISE EXCEPTION 'Existing active paid subscription requires review'; END IF;
 -- Only verified settlement retires the existing Free subscription.
 -- Keep its historical dates; cancellation and activation are atomic.
 UPDATE commercial.subscriptions SET status='cancelled' WHERE user_id=o.user_id AND status='active' AND plan_id='free';
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES(o.user_id,o.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.manual_settlements(order_id,channel,reference,amount_cents,paid_at,subscription_id) VALUES(o.id,p_channel,p_reference,p_amount,p_paid_at,sid);
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION commercial.settle_manual_order(uuid,text,text,integer,timestamptz) FROM PUBLIC;
COMMIT;
