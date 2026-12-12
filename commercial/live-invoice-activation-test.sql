-- Run only against a disposable database with all settlement schemas installed.
BEGIN;
DO $$
DECLARE u uuid; i uuid; s uuid; again uuid; ref text:=repeat('a',64); k text; t timestamptz:=clock_timestamp(); rejected boolean:=false;
BEGIN
 k:='ethereum:1:0x'||ref;
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO u;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,created_at,expires_at)
 VALUES(u,'pro',999,'USD',t-interval '2 minutes',t+interval '1 hour') RETURNING id INTO i;
 INSERT INTO commercial.live_invoice_reservations(invoice_id,channel,asset,recipient,amount_atomic,expected_reference,created_at,expires_at)
 VALUES(i,'ethereum','ETH','0x'||repeat('b',40),100,ref,t-interval '1 minute',t+interval '1 hour');
 INSERT INTO commercial_receipts.inbox(receipt_key,channel,currency,amount) VALUES(k,'ethereum','ETH',100);
 BEGIN
 PERFORM commercial.activate_live_invoice(i,k,ref,'0x'||repeat('b',40),t);
 EXCEPTION WHEN raise_exception THEN rejected:=true;
 END;
 IF NOT rejected THEN RAISE EXCEPTION 'Unverified receipt accepted'; END IF;
 INSERT INTO commercial_receipts.eth_credits VALUES(k,100);
 rejected:=false;
 BEGIN
 PERFORM commercial.activate_live_invoice(i,k,ref,'0x'||repeat('c',40),t);
 EXCEPTION WHEN raise_exception THEN rejected:=true;
 END;
 IF NOT rejected THEN RAISE EXCEPTION 'Wrong recipient accepted'; END IF;
 rejected:=false;
 BEGIN
 PERFORM commercial.activate_live_invoice(i,k,ref,'0x'||repeat('b',40),t-interval '1 day');
 EXCEPTION WHEN raise_exception THEN rejected:=true;
 END;
 IF NOT rejected THEN RAISE EXCEPTION 'Out of window payment accepted'; END IF;
 IF EXISTS(SELECT 1 FROM commercial.subscriptions WHERE user_id=u) THEN RAISE EXCEPTION 'Rejected payment activated subscription'; END IF;
 s:=commercial.activate_live_invoice(i,k,ref,'0x'||repeat('b',40),t);
 again:=commercial.activate_live_invoice(i,k,ref,'0x'||repeat('b',40),t);
 IF s IS DISTINCT FROM again OR (SELECT status FROM commercial.invoices WHERE id=i)<>'paid'
 OR (SELECT count(*) FROM owner_finance.receipts WHERE channel='ethereum' AND external_id='0x'||ref)<>1
 OR (SELECT count(*) FROM commercial.subscriptions WHERE user_id=u AND status='active')<>1
 THEN RAISE EXCEPTION 'Settlement or replay invariant failed'; END IF;
END $$;
ROLLBACK;
