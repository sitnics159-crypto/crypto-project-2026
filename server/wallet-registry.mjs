import { OWNER } from '../commercial/ton-owner-proof.mjs';
import { TRON_OWNER } from '../wallet/tron-signing.mjs';
const ethereum=new Set(['0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3']);
export function createWalletRegistry(db){
 const subject=id=>{if(typeof id!=='string'||!id||id.length>255)throw Error('Invalid subject');return id;};
 return {
 async record(id,network,address){
  subject(id);
  if(typeof address!=='string'||!((network==='ethereum'&&ethereum.has(address.toLowerCase()))||(network==='ton'&&address===OWNER)||(network==='tron'&&address===TRON_OWNER)))throw Error('Invalid wallet');
  await db.query('INSERT INTO wallet_ownership.confirmations (subject,network,address) VALUES ($1,$2,$3) ON CONFLICT (subject,network) DO UPDATE SET verified_at=clock_timestamp() WHERE wallet_ownership.confirmations.address=EXCLUDED.address RETURNING network',[id,network,network==='ethereum'?address.toLowerCase():network==='tron'?TRON_OWNER:OWNER]).then(r=>{if(r.rowCount!==1){const error=Error('Wallet registry conflict');error.code='wallet_registry_conflict';throw error;}});
 },
 async readExistingPersonalRecipients(id){
  const rows=await this.read(id);
  if(!Array.isArray(rows)||rows.some(r=>!['ethereum','ton','tron'].includes(r?.network)||typeof r.address!=='string'))throw Error('Registry unavailable');
  const existing=[...ethereum].map(address=>({asset:'ETH',rail:'ethereum-mainnet',address}));
  existing.push({asset:'USDT',rail:'ton-mainnet',address:OWNER});
  for(const r of rows){if(r.network==='ethereum')existing.push({asset:'ETH',rail:'ethereum-mainnet',address:r.address});if(r.network==='ton')existing.push({asset:'USDT',rail:'ton-mainnet',address:r.address});}
  return existing;
 },
 async read(id){
  const {rows}=await db.query('SELECT network,address,verified_at FROM wallet_ownership.confirmations WHERE subject=$1 ORDER BY network',[subject(id)]);
  return rows;
 }
 };
}
