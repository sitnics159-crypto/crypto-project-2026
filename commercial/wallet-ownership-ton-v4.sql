-- Align the registry allowlist with the existing configured TON wallet (see #527 / #460).
-- This changes neither payment routing nor any ownership record.
-- Applied and tested in Neon production on 2026-12-16; no production records existed at apply time.
BEGIN;
ALTER TABLE wallet_ownership.confirmations ADD CONSTRAINT confirmations_owner_v4 CHECK (
 (network='ethereum' AND address IN ('0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3'))
 OR (network='ton' AND address='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8')
 OR (network='tron' AND address='TN3EZbMdEtQ6MYTckofZz5cgmTDcdJM3Fa')
);
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT confirmations_owner_v3;
COMMIT;
