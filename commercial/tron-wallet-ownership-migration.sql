BEGIN;
ALTER TABLE wallet_ownership.confirmations DROP CONSTRAINT confirmations_check;
ALTER TABLE wallet_ownership.confirmations ADD CONSTRAINT confirmations_check CHECK ((network='ethereum' AND address='0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59') OR (network='ton' AND address='0:08fce5af0aaa5f467f0a1591ae7a420091b5b382c3ffbe587fce06d150252efb') OR (network='tron' AND address='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E'));
COMMIT;
