BEGIN;
CREATE TABLE commercial.test_activations (
 invoice_id uuid PRIMARY KEY REFERENCES commercial.invoices(id),
 payment_id uuid NOT NULL UNIQUE REFERENCES commercial.test_payments(id),
 subscription_id uuid NOT NULL UNIQUE REFERENCES commercial.subscriptions(id)
);
CREATE FUNCTION commercial.activate_test_payment(p_payment uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, commercial AS $$
DECLARE p commercial.test_payments%ROWTYPE; i commercial.invoices%ROWTYPE; sid uuid; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM commercial.test_payments WHERE id=p_payment FOR UPDATE;
 SELECT * INTO STRICT i FROM commercial.invoices WHERE id=p.invoice_id FOR UPDATE;
 SELECT subscription_id INTO sid FROM commercial.test_activations WHERE payment_id=p_payment;
 IF FOUND THEN RETURN sid; END IF;
 t := clock_timestamp();
 IF i.status <> 'pending' OR i.expires_at <= t OR i.amount_cents <> p.amount_cents
 OR i.currency <> p.currency OR p.provider <> 'sandbox' OR i.plan_id NOT IN ('pro','business') THEN
 RAISE EXCEPTION 'Sandbox payment not eligible';
 END IF;
 -- No renewal or replacement of existing active subscriptions in this prototype.
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at)
 VALUES(i.user_id,i.plan_id,'active',t,t+interval '1 month') RETURNING id INTO sid;
 INSERT INTO commercial.test_activations VALUES(i.id,p.id,sid);
 UPDATE commercial.invoices SET status='paid' WHERE id=i.id;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION commercial.activate_test_payment(uuid) FROM PUBLIC;
COMMIT;
