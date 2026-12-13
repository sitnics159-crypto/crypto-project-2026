BEGIN;
-- Offline fixtures only; these tables never authorize an entitlement or financial ledger entry.
CREATE ROLE paynet_fixture_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE TABLE commercial.paynet_fixture_orders(
 invoice_id uuid PRIMARY KEY,
 user_id uuid NOT NULL,
 reservation_key uuid NOT NULL UNIQUE,
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 currency text NOT NULL CHECK(currency='EUR'),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE commercial.paynet_fixture_receipts(
 invoice_id uuid PRIMARY KEY REFERENCES commercial.paynet_fixture_orders(invoice_id),
 payment_id text NOT NULL UNIQUE CHECK(payment_id ~ '^fixture_[A-Za-z0-9_-]{1,120}$'),
 event_id text NOT NULL UNIQUE CHECK(event_id ~ '^fixture_[A-Za-z0-9_-]{1,120}$'),
 paid_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON commercial.paynet_fixture_orders,commercial.paynet_fixture_receipts FROM PUBLIC;
CREATE FUNCTION commercial.reserve_paynet_fixture(p_invoice uuid,p_user uuid,p_key uuid,p_amount integer,p_currency text,p_expires timestamptz)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE existing commercial.paynet_fixture_orders%ROWTYPE;
BEGIN
 IF p_invoice IS NULL OR p_user IS NULL OR p_key IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_currency IS DISTINCT FROM 'EUR' OR p_expires IS NULL OR NOT isfinite(p_expires) THEN RETURN 'denied'; END IF;
 SELECT * INTO existing FROM commercial.paynet_fixture_orders WHERE invoice_id=p_invoice;
 IF FOUND THEN
  IF (existing.user_id,existing.reservation_key,existing.amount_cents,existing.currency,existing.expires_at) IS NOT DISTINCT FROM (p_user,p_key,p_amount,p_currency,p_expires) THEN RETURN 'fixture_duplicate'; END IF;
  RETURN 'reconcile';
 END IF;
 IF p_expires<=clock_timestamp() THEN RETURN 'denied'; END IF;
 INSERT INTO commercial.paynet_fixture_orders(invoice_id,user_id,reservation_key,amount_cents,currency,expires_at)
 VALUES(p_invoice,p_user,p_key,p_amount,p_currency,p_expires) ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'fixture_reserved'; END IF;
 SELECT * INTO existing FROM commercial.paynet_fixture_orders WHERE invoice_id=p_invoice;
 IF FOUND AND (existing.user_id,existing.reservation_key,existing.amount_cents,existing.currency,existing.expires_at) IS NOT DISTINCT FROM (p_user,p_key,p_amount,p_currency,p_expires) THEN RETURN 'fixture_duplicate'; END IF;
 RETURN 'reconcile';
END $fn$;
CREATE FUNCTION commercial.record_paynet_fixture(p_invoice uuid,p_key uuid,p_payment text,p_event text,p_amount integer,p_currency text,p_paid_at timestamptz)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $fn$
DECLARE o commercial.paynet_fixture_orders%ROWTYPE; r commercial.paynet_fixture_receipts%ROWTYPE;
BEGIN
 IF p_invoice IS NULL OR p_key IS NULL OR p_payment IS NULL OR p_payment !~ '^fixture_[A-Za-z0-9_-]{1,120}$' OR p_event IS NULL OR p_event !~ '^fixture_[A-Za-z0-9_-]{1,120}$' OR p_paid_at IS NULL OR NOT isfinite(p_paid_at) THEN RETURN 'denied'; END IF;
 SELECT * INTO o FROM commercial.paynet_fixture_orders WHERE invoice_id=p_invoice FOR UPDATE;
 IF NOT FOUND OR o.reservation_key IS DISTINCT FROM p_key OR o.amount_cents IS DISTINCT FROM p_amount OR o.currency IS DISTINCT FROM p_currency OR p_paid_at<o.created_at OR p_paid_at>o.expires_at OR p_paid_at>clock_timestamp() THEN RETURN 'unmatched'; END IF;
 INSERT INTO commercial.paynet_fixture_receipts(invoice_id,payment_id,event_id,paid_at) VALUES(p_invoice,p_payment,p_event,p_paid_at) ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'fixture_recorded'; END IF;
 SELECT * INTO r FROM commercial.paynet_fixture_receipts WHERE invoice_id=p_invoice;
 IF FOUND AND (r.payment_id,r.event_id,r.paid_at) IS NOT DISTINCT FROM (p_payment,p_event,p_paid_at) THEN RETURN 'fixture_duplicate'; END IF;
 RETURN 'reconcile';
END $fn$;
REVOKE ALL ON FUNCTION commercial.reserve_paynet_fixture(uuid,uuid,uuid,integer,text,timestamptz),commercial.record_paynet_fixture(uuid,uuid,text,text,integer,text,timestamptz) FROM PUBLIC;
GRANT USAGE ON SCHEMA commercial TO paynet_fixture_worker;
GRANT EXECUTE ON FUNCTION commercial.reserve_paynet_fixture(uuid,uuid,uuid,integer,text,timestamptz),commercial.record_paynet_fixture(uuid,uuid,text,text,integer,text,timestamptz) TO paynet_fixture_worker;
COMMIT;
