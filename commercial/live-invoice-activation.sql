-- Requires live-invoice-binding.sql and existing receipt tables.
-- No runtime grants. Only a trusted verifier may call this function after
-- independently verifying recipient, finality, payment time and order binding.
BEGIN;
ALTER TABLE commercial.live_invoice_settlements ADD COLUMN subscription_id uuid NOT NULL UNIQUE REFERENCES commercial.subscriptions(id);
CREATE FUNCTION commercial.activate_live_invoice(p_invoice uuid,p_receipt text,p_reference text,p_recipient text,p_paid_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE i commercial.invoices%ROWTYPE; r commercial.live_invoice_reservations%ROWTYPE;
 sid uuid; prior commercial.live_invoice_settlements%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT i FROM commercial.invoices WHERE id=p_invoice FOR UPDATE;
 SELECT * INTO STRICT r FROM commercial.live_invoice_reservations WHERE invoice_id=p_invoice FOR UPDATE;
 SELECT * INTO prior FROM commercial.live_invoice_settlements WHERE invoice_id=p_invoice;
 IF FOUND THEN
  IF prior.receipt_key=p_receipt AND prior.canonical_reference=p_reference THEN RETURN prior.subscription_id; END IF;
  RAISE EXCEPTION 'Invoice already settled';
 END IF;
 t:=clock_timestamp();
 IF p_paid_at IS NULL OR p_paid_at<greatest(i.created_at,r.created_at) OR p_paid_at>least(i.expires_at,r.expires_at,t)
 OR i.status<>'pending' OR i.amount_cents<=0 OR i.plan_id NOT IN ('pro','business')
 OR p_reference IS DISTINCT FROM r.expected_reference OR p_recipient IS DISTINCT FROM r.recipient THEN
 RAISE EXCEPTION 'Payment not eligible';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM commercial_receipts.inbox x WHERE x.receipt_key=p_receipt AND x.channel=r.channel AND x.currency=r.asset AND x.amount=r.amount_atomic) THEN RAISE EXCEPTION 'Receipt mismatch'; END IF;
 IF r.channel='ethereum' THEN
  IF p_receipt IS DISTINCT FROM 'ethereum:1:0x'||p_reference OR NOT EXISTS(SELECT 1 FROM commercial_receipts.eth_credits c WHERE c.receipt_key=p_receipt AND c.amount=r.amount_atomic) THEN RAISE EXCEPTION 'Ethereum credit missing'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM commercial_receipts.ton_canonical_credits c WHERE c.receipt_key=p_receipt AND c.message_hash=p_reference AND c.amount=r.amount_atomic) THEN RAISE EXCEPTION 'TON credit missing'; END IF;
 END IF;
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at)
 VALUES(i.user_id,i.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.live_invoice_settlements(invoice_id,receipt_key,channel,canonical_reference,subscription_id)
 VALUES(i.id,p_receipt,r.channel,p_reference,sid);
 INSERT INTO owner_finance.receipts(channel,external_id,currency,amount_atomic,decimals,recipient,received_at,verified_at,evidence_ref,purpose)
 VALUES(r.channel,CASE WHEN r.channel='ethereum' THEN '0x'||p_reference ELSE p_reference END,
 r.asset,r.amount_atomic,CASE WHEN r.channel='ethereum' THEN 18 ELSE 6 END,
 r.recipient,p_paid_at,t,p_receipt,'revenue');
 UPDATE commercial.invoices SET status='paid' WHERE id=i.id;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION commercial.activate_live_invoice(uuid,text,text,text,timestamptz) FROM PUBLIC;
COMMIT;
