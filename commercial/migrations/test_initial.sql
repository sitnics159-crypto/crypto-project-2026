BEGIN;
DO $$
DECLARE uid uuid;
BEGIN
 IF (SELECT count(*) FROM commercial.plans WHERE (id,price_cents,currency) IN (('free',0,'USD'),('pro',999,'USD'),('business',4900,'USD'))) <> 3 THEN
 RAISE EXCEPTION 'Tariff mismatch'; END IF;
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO uid;
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES(uid,'pro','active',now(),now()+interval '1 month');
 BEGIN
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES(uid,'business','active',now(),now()+interval '1 month');
 RAISE EXCEPTION 'Duplicate active subscription accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES(uid,'pro','pending',now(),now());
 RAISE EXCEPTION 'Invalid subscription period accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(uid,'pro',-1,'USD',now()+interval '1 day');
 RAISE EXCEPTION 'Negative invoice accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
