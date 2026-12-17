-- P0: manual USD settlement + finance ledger. Explicit production approval required.
-- Apply this migration INSTEAD OF manual-usd-ledger-compatibility-v1.sql on the
-- existing production schema (preflight: no previously settled manual orders).
-- No payments, receipts, subscriptions or permissions are activated by migration.
BEGIN;
LOCK TABLE commercial.manual_orders, commercial.manual_settlements, owner_finance.receipts IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM commercial.manual_settlements) THEN
   RAISE EXCEPTION 'Existing manual settlements require individually verified reconciliation';
 END IF;
END $$;
ALTER TABLE owner_finance.receipts DROP CONSTRAINT receipts_channel_check;
ALTER TABLE owner_finance.receipts ADD CONSTRAINT receipts_channel_check
 CHECK (channel IN ('paynet_bank','ethereum','ton','bank_transfer','licensed_payment_provider'));
ALTER TABLE owner_finance.receipts DROP CONSTRAINT receipts_check1;
ALTER TABLE owner_finance.receipts ADD CONSTRAINT receipts_check1 CHECK (
 (channel='paynet_bank' AND currency IN ('MDL','EUR','GBP') AND decimals=2)
 OR (channel='ethereum' AND currency='ETH' AND decimals=18 AND external_id ~ '^0x[0-9a-f]{64}$' AND recipient ~ '^0x[0-9a-f]{40}$')
 OR (channel='ton' AND currency='USDT' AND decimals=6 AND external_id ~ '^[0-9a-f]{64}$' AND recipient ~ '^0:[0-9a-f]{64}$')
 OR (channel IN ('bank_transfer','licensed_payment_provider') AND currency='USD' AND decimals=2)
);
-- Default fail closed: existing and new orders are ineligible for real settlement
-- until the trusted operator explicitly records a verified live order.
ALTER TABLE commercial.manual_orders ADD COLUMN live_payment_approved boolean NOT NULL DEFAULT false;
ALTER TABLE commercial.manual_settlements ADD COLUMN receipt_id bigint NOT NULL UNIQUE
 REFERENCES owner_finance.receipts(receipt_id);
-- Retire the legacy entry point so it cannot bypass receipt registration.
CREATE OR REPLACE FUNCTION commercial.settle_manual_order(p_order uuid,p_channel text,p_reference text,p_amount integer,p_paid_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'Legacy settlement disabled; verified recipient and evidence reference required';
END $$;
REVOKE ALL ON FUNCTION commercial.settle_manual_order(uuid,text,text,integer,timestamptz) FROM PUBLIC;
CREATE FUNCTION commercial.settle_manual_order(p_order uuid,p_channel text,p_reference text,p_amount integer,p_paid_at timestamptz,p_recipient text,p_evidence_ref text)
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
 IF EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=o.user_id AND status='active' AND plan_id<>'free') THEN
   RAISE EXCEPTION 'Existing active paid subscription requires review';
 END IF;
 -- No ON CONFLICT DO NOTHING: duplicate payment or any failure aborts all writes.
 INSERT INTO owner_finance.receipts(channel,external_id,currency,amount_atomic,decimals,recipient,received_at,verified_at,evidence_ref,purpose)
 VALUES(p_channel,p_reference,'USD',p_amount,2,p_recipient,p_paid_at,t,p_evidence_ref,'revenue') RETURNING receipt_id INTO rid;
 UPDATE commercial.subscriptions SET status='cancelled' WHERE user_id=o.user_id AND status='active' AND plan_id='free';
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at)
 VALUES(o.user_id,o.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.manual_settlements(order_id,channel,reference,amount_cents,paid_at,subscription_id,receipt_id)
 VALUES(o.id,p_channel,p_reference,p_amount,p_paid_at,sid,rid);
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION commercial.settle_manual_order(uuid,text,text,integer,timestamptz,text,text) FROM PUBLIC;
COMMIT;
