BEGIN;

ALTER TABLE commercial.test_payments
 DROP CONSTRAINT test_payments_provider_check,
 ADD CONSTRAINT test_payments_provider_check CHECK (provider IN ('sandbox', 'stripe_test'));

CREATE FUNCTION commercial.activate_stripe_test_receipt(p_invoice uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, commercial AS $function$
DECLARE
 receipt commercial.stripe_test_payment_receipts%ROWTYPE;
 attempt commercial.checkout_attempts%ROWTYPE;
 invoice commercial.invoices%ROWTYPE;
 payment uuid;
 entitlement uuid;
 activated_at timestamptz;
BEGIN
 SELECT * INTO STRICT attempt FROM commercial.checkout_attempts
  WHERE invoice_id = p_invoice FOR UPDATE;
 SELECT * INTO STRICT invoice FROM commercial.invoices WHERE id = p_invoice FOR UPDATE;
 SELECT * INTO STRICT receipt FROM commercial.stripe_test_payment_receipts WHERE invoice_id = p_invoice;

 IF attempt.provider <> 'stripe' OR attempt.stripe_test_session_id IS DISTINCT FROM receipt.checkout_session_id
    OR invoice.amount_cents <> receipt.amount_cents OR lower(invoice.currency) <> receipt.currency THEN
  RAISE EXCEPTION 'Stripe test receipt does not match checkout';
 END IF;

 SELECT a.subscription_id INTO entitlement
 FROM commercial.test_activations a
 JOIN commercial.test_payments p ON p.id = a.payment_id
 WHERE a.invoice_id = p_invoice AND p.provider = 'stripe_test'
   AND p.external_payment_id = receipt.payment_intent_id;
 IF FOUND THEN
  IF invoice.status <> 'paid' OR attempt.status <> 'paid'
     OR attempt.provider_payment_id IS DISTINCT FROM receipt.payment_intent_id THEN
   RAISE EXCEPTION 'Stripe test activation must be reconciled';
  END IF;
  RETURN entitlement;
 END IF;

 activated_at := clock_timestamp();
 IF attempt.status NOT IN ('created', 'pending') OR invoice.status <> 'pending'
    OR invoice.expires_at <= activated_at OR invoice.plan_id NOT IN ('pro', 'business') THEN
  RAISE EXCEPTION 'Stripe test payment not eligible';
 END IF;

 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency)
 VALUES(p_invoice,'stripe_test',receipt.event_id,receipt.payment_intent_id,invoice.amount_cents,invoice.currency)
 RETURNING id INTO payment;
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at)
 VALUES(invoice.user_id,invoice.plan_id,'active',activated_at,activated_at+interval '1 month')
 RETURNING id INTO entitlement;
 INSERT INTO commercial.test_activations(invoice_id,payment_id,subscription_id)
 VALUES(p_invoice,payment,entitlement);
 UPDATE commercial.invoices SET status = 'paid' WHERE id = p_invoice;
 UPDATE commercial.checkout_attempts SET status = 'paid', provider_payment_id = receipt.payment_intent_id
  WHERE invoice_id = p_invoice;
 RETURN entitlement;
END $function$;

REVOKE ALL ON FUNCTION commercial.activate_stripe_test_receipt(uuid) FROM PUBLIC;
COMMIT;
