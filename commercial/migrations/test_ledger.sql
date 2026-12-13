BEGIN;
DO $$
DECLARE uid uuid; iid uuid; pid uuid; sid uuid;
BEGIN
 INSERT INTO commercial.users DEFAULT VALUES RETURNING id INTO uid;
 INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES(uid,'pro',999,'USD',now()+interval '1 day') RETURNING id INTO iid;
 INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,amount_cents,currency) VALUES(iid,'sandbox','ledger-test',999,'USD') RETURNING id INTO pid;
 sid:=commercial.activate_test_payment(pid);
 PERFORM commercial.activate_test_payment(pid);
 INSERT INTO commercial.test_ledger(kind,amount_cents,reference) VALUES('expense',200,'expense:test');
 IF NOT EXISTS(SELECT 1 FROM commercial.test_financial_summary WHERE revenue_cents=999 AND expense_cents=200 AND net_cents=799) THEN RAISE EXCEPTION 'Incorrect totals'; END IF;
 BEGIN
 UPDATE commercial.test_ledger SET amount_cents=1;
 RAISE EXCEPTION 'Mutation accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Journal is append-only' THEN RAISE; END IF;
 END;
 BEGIN
 DELETE FROM commercial.test_ledger;
 RAISE EXCEPTION 'Deletion accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Journal is append-only' THEN RAISE; END IF;
 END;
 BEGIN
 TRUNCATE commercial.test_ledger;
 RAISE EXCEPTION 'Truncation accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'Journal is append-only' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM commercial.test_ledger WHERE payment_id=pid) <> 1 THEN RAISE EXCEPTION 'Payment ledger changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM commercial.test_ledger WHERE reference='expense:test' AND amount_cents=200) THEN RAISE EXCEPTION 'Expense ledger changed'; END IF;
END $$;
ROLLBACK;
