BEGIN;
CREATE TABLE commercial.test_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 invoice_id uuid NOT NULL REFERENCES commercial.invoices(id),
 provider text NOT NULL CHECK (provider = 'sandbox'),
 external_event_id text NOT NULL CHECK (length(external_event_id) BETWEEN 1 AND 200),
 amount_cents integer NOT NULL CHECK (amount_cents > 0),
 currency text NOT NULL CHECK (currency = 'USD'),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider,external_event_id)
);
COMMIT;
