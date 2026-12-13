BEGIN;
DO $test$
DECLARE
 first_user uuid;
 second_user uuid;
 count_owned integer;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO first_user;
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO second_user;
 INSERT INTO commercial.neon_identities VALUES
  ('https://issuer-a.example/neondb/auth', 'subject', first_user),
  ('https://issuer-b.example/neondb/auth', 'subject', second_user);
 INSERT INTO commercial.subscriptions(user_id, plan_id, status, starts_at, ends_at)
 VALUES (first_user, 'pro', 'active', now(), now() + interval '1 day');
 SELECT count(*) INTO count_owned FROM commercial.neon_identities i
 JOIN commercial.subscriptions s ON s.user_id = i.user_id
 WHERE i.issuer = 'https://issuer-b.example/neondb/auth' AND i.subject = 'subject';
 IF count_owned <> 0 THEN RAISE EXCEPTION 'Subscription crossed issuer boundary'; END IF;
 BEGIN
  INSERT INTO commercial.neon_identities VALUES ('https://issuer-a.example/neondb/auth', 'subject', second_user);
  RAISE EXCEPTION 'Duplicate provider identity accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 BEGIN
  INSERT INTO commercial.neon_identities VALUES ('https://issuer-a.example/neondb/auth', 'another', first_user);
  RAISE EXCEPTION 'Second subject assigned to same user under same issuer';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
END;
$test$;
ROLLBACK;
