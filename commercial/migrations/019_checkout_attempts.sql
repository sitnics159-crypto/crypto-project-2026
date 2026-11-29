-- Isolated sandbox foundation. No live provider calls.
CREATE TABLE commercial.checkout_attempts (
 invoice_id uuid PRIMARY KEY REFERENCES commercial.invoices(id),
 provider text NOT NULL CHECK (provider IN ('stripe','paddle','paypal','adyen','checkout')),
 method text NOT NULL CHECK (method IN ('card','google_pay')),
 idempotency_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','pending','unknown','paid','failed')),
 provider_payment_id text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider,provider_payment_id)
);
REVOKE ALL ON commercial.checkout_attempts FROM PUBLIC;
-- Reserve before network I/O; a conflicting invoice must be reconciled, not charged again.
