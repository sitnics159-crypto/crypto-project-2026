BEGIN;

ALTER TABLE personal_wallet.ownership_proofs
DROP CONSTRAINT ownership_proofs_asset_check,
ADD CONSTRAINT ownership_proofs_asset_check
CHECK (asset IN ('ETH','TON','BTC'));

COMMIT;
