-- One-time USD 49 research report, not a subscription.
-- Depends on manual-usd-ledger-atomic-v2.sql. Apply only after explicit production review.
-- No live payment rail, payouts, browser access, or automatic delivery.
BEGIN;
CREATE FUNCTION commercial.valid_report_hashes(p_hashes text[])
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path TO pg_catalog AS $$
 SELECT COALESCE(array_ndims(p_hashes)=1 AND array_lower(p_hashes,1)=1
   AND cardinality(p_hashes) BETWEEN 1 AND 20
   AND (SELECT count(*)=count(DISTINCT h) AND count(*)=count(h)
               AND bool_and(h ~ '^0x[0-9a-f]{64}$') FROM unnest(p_hashes) AS u(h)),false);
$$;
REVOKE ALL ON FUNCTION commercial.valid_report_hashes(text[]) FROM PUBLIC;
CREATE TABLE commercial.report_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES commercial.users(id),
 hashes text[] NOT NULL CHECK(commercial.valid_report_hashes(hashes)),
 amount_cents integer NOT NULL DEFAULT 4900 CHECK(amount_cents=4900),
 currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at),
 live_payment_approved boolean NOT NULL DEFAULT false,
 receipt_id bigint UNIQUE REFERENCES owner_finance.receipts(receipt_id),
 CHECK(receipt_id IS NULL OR live_payment_approved)
);
REVOKE ALL ON TABLE commercial.report_orders FROM PUBLIC, production_manual_order_worker, production_identity_worker;
CREATE FUNCTION commercial.settle_report_order(p_order uuid,p_channel text,p_reference text,p_amount integer,p_paid_at timestamptz,p_recipient text,p_evidence_ref text)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path TO pg_catalog AS $$
DECLARE o commercial.report_orders%ROWTYPE; r owner_finance.receipts%ROWTYPE; rid bigint; t timestamptz;
BEGIN
 SELECT * INTO STRICT o FROM commercial.report_orders WHERE id=p_order FOR UPDATE;
 IF NOT o.live_payment_approved THEN RAISE EXCEPTION 'Live report payment not approved'; END IF;
 IF p_amount IS DISTINCT FROM o.amount_cents OR p_channel IS NULL OR p_channel NOT IN ('bank_transfer','licensed_payment_provider')
 OR p_reference IS NULL OR p_reference IS DISTINCT FROM trim(p_reference) OR length(p_reference) NOT BETWEEN 8 AND 160
 OR p_recipient IS NULL OR p_recipient IS DISTINCT FROM trim(p_recipient) OR length(p_recipient) NOT BETWEEN 4 AND 160
 OR p_evidence_ref IS NULL OR p_evidence_ref IS DISTINCT FROM trim(p_evidence_ref) OR length(p_evidence_ref) NOT BETWEEN 8 AND 500
 OR p_paid_at IS NULL THEN RAISE EXCEPTION 'Invalid verified report payment evidence'; END IF;
 IF o.receipt_id IS NOT NULL THEN
   SELECT * INTO STRICT r FROM owner_finance.receipts WHERE receipt_id=o.receipt_id;
   IF r.channel=p_channel AND r.external_id=p_reference AND r.currency='USD' AND r.amount_atomic=p_amount
     AND r.decimals=2 AND r.recipient=p_recipient AND r.received_at=p_paid_at AND r.evidence_ref=p_evidence_ref AND r.purpose='revenue'
   THEN RETURN o.receipt_id; END IF;
   RAISE EXCEPTION 'Report order already settled with different evidence';
 END IF;
 t:=clock_timestamp();
 IF p_paid_at<o.created_at OR p_paid_at>least(o.expires_at,t) THEN RAISE EXCEPTION 'Invalid report payment time'; END IF;
 INSERT INTO owner_finance.receipts(channel,external_id,currency,amount_atomic,decimals,recipient,received_at,verified_at,evidence_ref,purpose)
 VALUES(p_channel,p_reference,'USD',p_amount,2,p_recipient,p_paid_at,t,p_evidence_ref,'revenue') RETURNING receipt_id INTO rid;
 UPDATE commercial.report_orders SET receipt_id=rid WHERE id=o.id;
 RETURN rid;
END $$;
REVOKE ALL ON FUNCTION commercial.settle_report_order(uuid,text,text,integer,timestamptz,text,text) FROM PUBLIC, production_manual_order_worker, production_identity_worker;
COMMIT;
