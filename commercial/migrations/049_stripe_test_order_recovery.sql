BEGIN;
-- Explicit owner-only recovery of already stored verified Sandbox evidence.
CREATE FUNCTION commercial.activate_verified_stripe_test_order_internal(p_invoice uuid,p_recover boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE i commercial.invoices%ROWTYPE; a commercial.checkout_attempts%ROWTYPE;
 w commercial.stripe_test_payment_receipts%ROWTYPE; l commercial.stripe_test_link_receipts%ROWTYPE;
 has_w boolean; has_l boolean; intent text; event_key text; sid uuid; pid uuid; t timestamptz;
BEGIN
 SELECT * INTO STRICT i FROM commercial.invoices WHERE id=p_invoice;
 PERFORM 1 FROM commercial.users WHERE id=i.user_id FOR UPDATE;
 -- Serialize the two Stripe channels and renewal inserts while reconciling identities.
 LOCK TABLE commercial.stripe_test_payment_receipts,commercial.stripe_test_link_receipts,commercial.stripe_test_renewals IN SHARE ROW EXCLUSIVE MODE;
 SELECT * INTO STRICT a FROM commercial.checkout_attempts WHERE invoice_id=p_invoice FOR UPDATE;
 SELECT * INTO STRICT i FROM commercial.invoices WHERE id=p_invoice FOR UPDATE;
 SELECT * INTO w FROM commercial.stripe_test_payment_receipts WHERE invoice_id=p_invoice; has_w:=FOUND;
 SELECT * INTO l FROM commercial.stripe_test_link_receipts WHERE invoice_id=p_invoice; has_l:=FOUND;
 IF NOT has_w AND NOT has_l THEN RAISE EXCEPTION 'Stripe evidence required'; END IF;
 IF a.provider<>'stripe' OR i.plan_id NOT IN ('pro','business') THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
 IF has_w THEN
  IF a.stripe_test_session_id IS DISTINCT FROM w.checkout_session_id OR i.amount_cents<>w.amount_cents OR lower(i.currency)<>w.currency THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
  intent:=w.payment_intent_id; event_key:=w.event_id;
 END IF;
 IF has_l THEN
  IF i.user_id<>l.user_id OR a.idempotency_key<>l.reservation_key OR a.stripe_test_payment_link_id IS DISTINCT FROM l.payment_link_id OR a.stripe_test_session_id IS DISTINCT FROM l.session_id OR i.amount_cents<>l.amount_cents OR lower(i.currency)<>l.currency OR i.plan_id<>'pro' THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
  IF has_w AND ROW(w.checkout_session_id,w.stripe_invoice_id,w.invoice_payment_id,w.payment_intent_id,w.stripe_subscription_id) IS DISTINCT FROM ROW(l.session_id,l.stripe_invoice_id,l.invoice_payment_id,l.payment_intent_id,l.stripe_subscription_id) THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
  intent:=l.payment_intent_id;
  IF NOT has_w THEN event_key:='stripe-api:'||l.invoice_payment_id; END IF;
 END IF;
 IF length(event_key)>200 OR length(intent)>200 THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.stripe_test_payment_receipts x WHERE x.invoice_id<>p_invoice AND (x.payment_intent_id=intent OR (has_l AND (x.stripe_invoice_id=l.stripe_invoice_id OR x.invoice_payment_id=l.invoice_payment_id OR x.stripe_subscription_id=l.stripe_subscription_id))))
 OR EXISTS(SELECT 1 FROM commercial.stripe_test_link_receipts x WHERE x.invoice_id<>p_invoice AND (x.payment_intent_id=intent OR (has_w AND (x.stripe_invoice_id=w.stripe_invoice_id OR x.invoice_payment_id=w.invoice_payment_id OR x.stripe_subscription_id=w.stripe_subscription_id))))
 OR EXISTS(SELECT 1 FROM commercial.stripe_test_renewals x WHERE x.payment_intent_id=intent OR (has_w AND (x.stripe_invoice_id=w.stripe_invoice_id OR x.invoice_payment_id=w.invoice_payment_id)) OR (has_l AND (x.stripe_invoice_id=l.stripe_invoice_id OR x.invoice_payment_id=l.invoice_payment_id)))
 THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
 SELECT v.subscription_id INTO sid FROM commercial.test_activations v JOIN commercial.test_payments p ON p.id=v.payment_id WHERE v.invoice_id=p_invoice AND p.provider='stripe_test' AND p.external_payment_id=intent AND p.amount_cents=i.amount_cents AND p.currency=i.currency;
 IF FOUND THEN
  IF i.status<>'paid' OR a.status<>'paid' OR a.provider_payment_id IS DISTINCT FROM intent THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
  RETURN sid;
 END IF;
 t:=clock_timestamp();
 IF i.status<>'pending' OR a.status NOT IN ('created','pending') THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
 IF p_recover IS TRUE THEN
  -- Recovery is manual and requires durable API evidence of timely payment.
  IF NOT has_l OR a.stripe_test_expires_at IS NULL
   OR t<least(i.expires_at,to_timestamp(a.stripe_test_expires_at))
   OR l.paid_at<floor(extract(epoch FROM i.created_at))
   OR l.paid_at>=least(extract(epoch FROM i.expires_at),a.stripe_test_expires_at)
   OR EXISTS(SELECT 1 FROM commercial.invoices newer WHERE newer.user_id=i.user_id AND newer.id<>i.id AND newer.created_at>=i.created_at)
   OR EXISTS(SELECT 1 FROM commercial.subscriptions s WHERE s.user_id=i.user_id AND (s.status='active' OR s.starts_at>=i.created_at))
  THEN RAISE EXCEPTION 'Stripe recovery reconciliation required'; END IF;
 ELSE
  IF i.expires_at<=t OR (has_l AND a.stripe_test_expires_at<=extract(epoch FROM t)) THEN RAISE EXCEPTION 'Stripe activation reconciliation required'; END IF;
 END IF;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency) VALUES(p_invoice,'stripe_test',event_key,intent,i.amount_cents,i.currency) RETURNING id INTO pid;
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES(i.user_id,i.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.test_activations(invoice_id,payment_id,subscription_id) VALUES(p_invoice,pid,sid);
 UPDATE commercial.invoices SET status='paid' WHERE id=p_invoice;
 UPDATE commercial.checkout_attempts SET status='paid',provider_payment_id=intent WHERE invoice_id=p_invoice;
 RETURN sid;
END $fn$;
REVOKE ALL ON FUNCTION commercial.activate_verified_stripe_test_order_internal(uuid,boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION commercial.activate_verified_stripe_test_order(p_invoice uuid) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 SELECT commercial.activate_verified_stripe_test_order_internal(p_invoice,false);
$fn$;
REVOKE ALL ON FUNCTION commercial.activate_verified_stripe_test_order(uuid) FROM PUBLIC;
CREATE FUNCTION commercial.recover_verified_stripe_test_order(p_invoice uuid) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
 SELECT commercial.activate_verified_stripe_test_order_internal(p_invoice,true);
$fn$;
REVOKE ALL ON FUNCTION commercial.recover_verified_stripe_test_order(uuid) FROM PUBLIC;
-- No runtime grant. Operator must freshly reconcile refunds/disputes before use.
COMMIT;
