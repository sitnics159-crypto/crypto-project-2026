-- Explicit deployment only. No grants, activation, or startup wiring.
BEGIN;
CREATE TABLE commercial.live_invoice_reservations (
 invoice_id uuid PRIMARY KEY REFERENCES commercial.invoices(id),
 channel text NOT NULL CHECK(channel IN ('ethereum','ton')),
 asset text NOT NULL CHECK(asset IN ('ETH','USDT')),
 recipient text NOT NULL CHECK(length(recipient)>0),
 amount_atomic numeric(36,0) NOT NULL CHECK(amount_atomic>0),
 expected_reference text NOT NULL CHECK(expected_reference ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at),
 CHECK ((channel='ethereum' AND asset='ETH') OR (channel='ton' AND asset='USDT')),
 UNIQUE(channel,expected_reference)
);
CREATE TABLE commercial.live_invoice_settlements (
 invoice_id uuid PRIMARY KEY REFERENCES commercial.live_invoice_reservations(invoice_id),
 receipt_key text NOT NULL UNIQUE REFERENCES commercial_receipts.inbox(receipt_key),
 channel text NOT NULL CHECK(channel IN ('ethereum','ton')),
 canonical_reference text NOT NULL CHECK(canonical_reference ~ '^[0-9a-f]{64}$'),
 settled_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(channel,canonical_reference)
);
REVOKE ALL ON commercial.live_invoice_reservations, commercial.live_invoice_settlements FROM PUBLIC;
COMMIT;
