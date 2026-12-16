-- Explicit production approval required. No receipts are inserted.
BEGIN;
ALTER TABLE owner_finance.receipts DROP CONSTRAINT receipts_channel_check;
ALTER TABLE owner_finance.receipts ADD CONSTRAINT receipts_channel_check
 CHECK (channel IN ('paynet_bank','ethereum','ton','bank_transfer','licensed_payment_provider'));
ALTER TABLE owner_finance.receipts DROP CONSTRAINT receipts_check1;
ALTER TABLE owner_finance.receipts ADD CONSTRAINT receipts_check1 CHECK (
 (channel='paynet_bank' AND currency IN ('MDL','EUR','GBP') AND decimals=2)
 OR (channel='ethereum' AND currency='ETH' AND decimals=18 AND external_id ~ '^0x[0-9a-f]{64}$' AND recipient ~ '^0x[0-9a-f]{40}$')
 OR (channel='ton' AND currency='USDT' AND decimals=6 AND external_id ~ '^[0-9a-f]{64}$' AND recipient ~ '^0:[0-9a-f]{64}$')
 OR (channel IN ('bank_transfer','licensed_payment_provider') AND currency='USD' AND decimals=2)
);
COMMIT;
