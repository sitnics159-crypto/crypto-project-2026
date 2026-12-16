-- Ownership registry only. Requires explicit production authorization.
-- Existing records are never deleted or rewritten; incompatible records abort the transaction.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE wallet_ownership.confirmations ADD CONSTRAINT confirmations_owner_v6 CHECK (
 (network='ethereum' AND address IN ('0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3'))
 OR (network='ton' AND address='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8')
 OR (network='tron' AND address='TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM')
);
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT confirmations_owner_v5;
COMMIT;
