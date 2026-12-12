BEGIN;
ALTER TABLE wallet_ownership.confirmations ADD CONSTRAINT confirmations_owner_v3 CHECK (
 (network='ethereum' AND address IN ('0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3'))
 OR (network='ton' AND address='0:08fce5af0aaa5f467f0a1591ae7a420091b5b382c3ffbe587fce06d150252efb')
 OR (network='tron' AND address='TN3EZbMdEtQ6MYTckofZz5cgmTDcdJM3Fa')
);
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT confirmations_owner_v2;
COMMIT;
