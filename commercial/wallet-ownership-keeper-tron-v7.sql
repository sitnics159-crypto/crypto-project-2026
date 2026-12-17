-- Draft: ownership registry only; no receipts or funds. Explicit production authorization required.
-- Preflight: confirm installed schema/version and verify no incompatible TRON proof exists.
-- Add new constraint before removing either supported predecessor. Any failure rolls back.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE predecessor text;
BEGIN
 SELECT conname INTO STRICT predecessor FROM pg_constraint
 WHERE conrelid='wallet_ownership.confirmations'::regclass
 AND conname IN ('confirmations_owner_v5','confirmations_owner_v6');
 IF EXISTS(SELECT 1 FROM wallet_ownership.confirmations WHERE network='tron' AND address<>'TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E') THEN
   RAISE EXCEPTION 'Existing TRON ownership records require explicit reviewed reconciliation; migration aborted';
 END IF;
END $$;
ALTER TABLE wallet_ownership.confirmations ADD CONSTRAINT confirmations_owner_v7 CHECK (
 (network='ethereum' AND address IN ('0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3'))
 OR (network='ton' AND address='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8')
 OR (network='tron' AND address='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E')
);
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT IF EXISTS confirmations_owner_v5;
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT IF EXISTS confirmations_owner_v6;
COMMIT;
