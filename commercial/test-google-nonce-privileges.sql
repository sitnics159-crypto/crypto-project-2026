BEGIN;
INSERT INTO commercial.test_google_nonces(nonce_hash,browser_hash,created_at,expires_at)
VALUES(decode(repeat('ab',32),'hex'),decode(repeat('cd',32),'hex'),now()-interval '6 minutes',now()-interval '1 minute');
SET LOCAL ROLE commercial_test_nonce_runtime;
INSERT INTO commercial.test_google_nonces(nonce_hash,browser_hash,created_at,expires_at)
VALUES(decode(repeat('ef',32),'hex'),decode(repeat('cd',32),'hex'),now(),now()+interval '5 minutes');
UPDATE commercial.test_google_nonces SET consumed_at=clock_timestamp() WHERE nonce_hash=decode(repeat('ef',32),'hex');
DO $$ BEGIN
 BEGIN DELETE FROM commercial.test_google_nonces; RAISE EXCEPTION 'Runtime delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE commercial.test_google_nonces SET expires_at=now(); RAISE EXCEPTION 'Runtime expiry update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM commercial.cleanup_test_google_nonces(); RAISE EXCEPTION 'Runtime cleanup allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE commercial_test_nonce_cleanup;
DO $$ BEGIN
 IF commercial.cleanup_test_google_nonces()<>1 THEN RAISE EXCEPTION 'Unexpected cleanup count'; END IF;
 BEGIN DELETE FROM commercial.test_google_nonces; RAISE EXCEPTION 'Direct cleanup delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO commercial.test_google_nonces(nonce_hash,browser_hash,created_at,expires_at) VALUES(decode(repeat('12',32),'hex'),decode(repeat('34',32),'hex'),now(),now()+interval '5 minutes'); RAISE EXCEPTION 'Cleanup insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM nonce_hash FROM commercial.test_google_nonces; RAISE EXCEPTION 'Cleanup read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM commercial.test_google_nonces WHERE nonce_hash=decode(repeat('ab',32),'hex')) OR NOT EXISTS(SELECT 1 FROM commercial.test_google_nonces WHERE nonce_hash=decode(repeat('ef',32),'hex') AND consumed_at IS NOT NULL) THEN RAISE EXCEPTION 'Cleanup preservation failed'; END IF;
END $$;
ROLLBACK;
