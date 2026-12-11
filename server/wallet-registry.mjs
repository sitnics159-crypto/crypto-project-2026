import { OWNER } from '../commercial/ton-owner-proof.mjs';
const tron='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E';
const ethereum='0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59';
export function createWalletRegistry(db){
 const subject=id=>{if(typeof id!=='string'||!id||id.length>255)throw Error('Invalid subject');return id;};
 return {
 async record(id,network,address){
  subject(id);
  if(typeof address!=='string'||!((network==='ethereum'&&address.toLowerCase()===ethereum)||(network==='ton'&&address===OWNER)||(network==='tron'&&address===tron)))throw Error('Invalid wallet');
  await db.query('INSERT INTO wallet_ownership.confirmations (subject,network,address) VALUES ($1,$2,$3) ON CONFLICT (subject,network) DO UPDATE SET verified_at=clock_timestamp() WHERE wallet_ownership.confirmations.address=EXCLUDED.address RETURNING network',[id,network,network==='ethereum'?ethereum:network==='tron'?tron:OWNER]).then(r=>{if(r.rowCount!==1)throw Error('Wallet registry conflict');});
 },
 async read(id){
  const {rows}=await db.query('SELECT network,address,verified_at FROM wallet_ownership.confirmations WHERE subject=$1 ORDER BY network',[subject(id)]);
  return rows;
 }
 };
}
