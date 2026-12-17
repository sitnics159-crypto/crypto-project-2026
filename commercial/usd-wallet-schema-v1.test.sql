-- Run only in a disposable database after commercial.users and the draft schema exist.
BEGIN;
INSERT INTO commercial.users(id) VALUES ('11111111-1111-4111-8111-111111111111');
INSERT INTO usd_wallet.providers(provider_key,display_name) VALUES ('test_provider','Synthetic test only');
INSERT INTO usd_wallet.accounts(user_id,provider_key,external_account_ref) VALUES ('11111111-1111-4111-8111-111111111111','test_provider','synthetic-account');
INSERT INTO usd_wallet.payment_events VALUES ('test_provider','event-1','synthetic-account','synthetic-evidence',now());
INSERT INTO usd_wallet.balances VALUES ('test_provider','event-1','synthetic-account',now(),0);
INSERT INTO usd_wallet.transactions VALUES ('test_provider','event-1','synthetic-account','synthetic-tx','credit',100,now());
DO $$
BEGIN
 BEGIN
  INSERT INTO usd_wallet.payment_events VALUES ('test_provider','event-1','synthetic-account','duplicate',now());
  RAISE EXCEPTION 'duplicate event accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO usd_wallet.balances VALUES ('test_provider','missing-event','synthetic-account',now(),100);
  RAISE EXCEPTION 'missing evidence accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO usd_wallet.payment_events VALUES ('test_provider','event-2','synthetic-account','synthetic-evidence-2',now());
  INSERT INTO usd_wallet.balances VALUES ('test_provider','event-2','synthetic-account',now(),-1);
  RAISE EXCEPTION 'negative balance accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO usd_wallet.payment_events VALUES ('test_provider','event-3','synthetic-account','synthetic-evidence-3',now());
  INSERT INTO usd_wallet.transactions VALUES ('test_provider','event-3','synthetic-account','synthetic-tx','credit',100,now());
  RAISE EXCEPTION 'duplicate transaction accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
ROLLBACK;
