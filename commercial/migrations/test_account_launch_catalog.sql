BEGIN;
DO $catalog_test$
DECLARE
  customer uuid;
  subscription_id uuid;
  invoice_id uuid;
  issuer constant text := 'https://isolated-fixture.example/neondb/auth';
  plan text;
BEGIN
  INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO customer;
  INSERT INTO commercial.neon_identities(issuer, subject, user_id)
    VALUES (issuer, 'fixture-subject', customer);
  INSERT INTO commercial.subscriptions(user_id, plan_id, status, starts_at, ends_at)
    VALUES (customer, 'pro', 'active', now() - interval '1 hour', now() + interval '1 hour')
    RETURNING id INTO subscription_id;
  INSERT INTO commercial.invoices(user_id, plan_id, amount_cents, currency, expires_at)
    VALUES (customer, 'pro', 999, 'USD', now() + interval '1 hour')
    RETURNING id INTO invoice_id;
  IF (SELECT price_cents FROM commercial.launch_catalog WHERE plan_id = 'pro') <> 2900 OR
     (SELECT price_cents FROM commercial.plans WHERE id = 'pro') <> 999 OR
     (SELECT count(*) FROM commercial.launch_catalog WHERE NOT checkout_enabled) <> 5 THEN
    RAISE EXCEPTION 'Legacy price, launch price or checkout policy changed';
  END IF;
  FOREACH plan IN ARRAY ARRAY['basic','enterprise'] LOOP
    UPDATE commercial.subscriptions SET plan_id=plan WHERE id=subscription_id;
    IF NOT EXISTS (
      SELECT FROM commercial.neon_identities i JOIN commercial.subscriptions s ON s.user_id=i.user_id
      WHERE i.subject='fixture-subject' AND s.id=subscription_id AND s.plan_id=plan
    ) THEN RAISE EXCEPTION 'Subscription or identity link was lost'; END IF;
  END LOOP;
  IF (SELECT amount_cents FROM commercial.invoices WHERE id=invoice_id) IS DISTINCT FROM 999 THEN
    RAISE EXCEPTION 'Historical invoice amount changed';
  END IF;
  BEGIN
    UPDATE commercial.subscriptions SET plan_id='unknown' WHERE id=subscription_id;
    RAISE EXCEPTION 'Unlisted subscription plan accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO commercial.invoices(user_id, plan_id, amount_cents, currency, expires_at)
      VALUES (customer, 'enterprise', 29900, 'USD', now() + interval '1 hour');
    RAISE EXCEPTION 'Legacy invoice schema unexpectedly accepted a launch-only plan';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END;
$catalog_test$;
ROLLBACK;
