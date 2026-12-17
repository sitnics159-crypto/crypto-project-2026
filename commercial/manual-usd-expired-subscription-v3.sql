-- Follow-up to manual-usd-ledger-atomic-v2.sql. Explicit production approval required.
-- No settlement, receipt, status change or payment happens when installing this function.
BEGIN;
CREATE OR REPLACE FUNCTION commercial.settle_manual_order(p_order uuid,p_channel text,p_reference text,p_amount integer,p_paid_at timestamptz,p_recipient text,p_evidence_ref text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO pg_catalog AS $$
DECLARE o commercial.manual_orders%ROWTYPE; existing commercial.manual_settlements%ROWTYPE;
 r owner_finance.receipts%ROWTYPE; sid uuid; rid bigint; t timestamptz;
BEGIN
 SELECT * INTO STRICT o FROM commercial.manual_orders WHERE id=p_order FOR UPDATE;
 IF NOT o.live_payment_approved THEN RAISE EXCEPTION 'Live payment not approved; test or unverified order'; END IF;
 IF o.currency IS DISTINCT FROM 'USD' OR p_channel IS NULL OR p_channel NOT IN ('bank_transfer','licensed_payment_provider')
 OR p_reference IS NULL OR p_reference IS DISTINCT FROM trim(p_reference) OR length(p_reference) NOT BETWEEN 8 AND 160
 OR p_recipient IS NULL OR p_recipient IS DISTINCT FROM trim(p_recipient) OR length(p_recipient) NOT BETWEEN 4 AND 160
 OR p_evidence_ref IS NULL OR p_evidence_ref IS DISTINCT FROM trim(p_evidence_ref) OR length(p_evidence_ref) NOT BETWEEN 8 AND 500
 OR p_amount IS DISTINCT FROM o.amount_cents OR p_amount <= 0 OR p_paid_at IS NULL
 THEN RAISE EXCEPTION 'Invalid verified payment evidence'; END IF;
 SELECT * INTO existing FROM commercial.manual_settlements WHERE order_id=p_order;
 IF FOUND THEN
   SELECT * INTO STRICT r FROM owner_finance.receipts WHERE receipt_id=existing.receipt_id;
   IF existing.channel=p_channel AND existing.reference=p_reference AND existing.amount_cents=p_amount AND existing.paid_at=p_paid_at
     AND r.channel=p_channel AND r.external_id=p_reference AND r.currency='USD' AND r.amount_atomic=p_amount
     AND r.decimals=2 AND r.recipient=p_recipient AND r.received_at=p_paid_at AND r.evidence_ref=p_evidence_ref AND r.purpose='revenue'
   THEN RETURN existing.subscription_id; END IF;
   RAISE EXCEPTION 'Order already settled with different evidence';
 END IF;
 t:=clock_timestamp();
 IF p_paid_at<o.created_at OR p_paid_at>least(o.expires_at,t) THEN RAISE EXCEPTION 'Invalid payment time'; END IF;
 PERFORM 1 FROM commercial.users WHERE id=o.user_id FOR UPDATE;
 -- Use the clock after the customer lock, matching the order's expiry-aware guard.
 t:=clock_timestamp();
 IF EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=o.user_id AND status='active' AND plan_id<>'free' AND ends_at>t) THEN
   RAISE EXCEPTION 'Existing active paid subscription requires review';
 END IF;
 -- No ON CONFLICT DO NOTHING: duplicate payment or any failure aborts all writes.
 INSERT INTO owner_finance.receipts(channel,external_id,currency,amount_atomic,decimals,recipient,received_at,verified_at,evidence_ref,purpose)
 VALUES(p_channel,p_reference,'USD',p_amount,2,p_recipient,p_paid_at,t,p_evidence_ref,'revenue') RETURNING receipt_id INTO rid;
 -- A paid subscription whose entitlement ended is expired, not cancelled.
 -- This update, the receipt and the new subscription roll back together.
 UPDATE commercial.subscriptions SET status='expired' WHERE user_id=o.user_id AND status='active' AND plan_id<>'free' AND ends_at<=t;
 UPDATE commercial.subscriptions SET status='cancelled' WHERE user_id=o.user_id AND status='active' AND plan_id='free';
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at)
 VALUES(o.user_id,o.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.manual_settlements(order_id,channel,reference,amount_cents,paid_at,subscription_id,receipt_id)
 VALUES(o.id,p_channel,p_reference,p_amount,p_paid_at,sid,rid);
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION commercial.settle_manual_order(uuid,text,text,integer,timestamptz,text,text) FROM PUBLIC, production_manual_order_worker, production_identity_worker;
COMMIT;
