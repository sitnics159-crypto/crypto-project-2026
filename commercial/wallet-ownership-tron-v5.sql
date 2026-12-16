-- Signature registry only; no balances, payments or existing records are changed.
-- Apply only after review and explicit production authorization.
BEGIN;
ALTER TABLE wallet_ownership.confirmations ADD CONSTRAINT confirmations_owner_v5 CHECK (
 (network='ethereum' AND address IN ('0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3'))
 OR (network='ton' AND address='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8')
 OR (network='tron' AND address='TWkj6SsMfWTaLiitTUEfjK2hjzJEAQfwnS')
);
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT confirmations_owner_v4;
COMMIT;
