import {createHash} from 'node:crypto';
import {ethereumKeccak256} from '../commercial/ethereum-owner-proof.mjs';

const BASE58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const hash256=bytes=>createHash('sha256').update(bytes).digest();

// BIP-173: native SegWit v0 P2WPKH/P2WSH, Mainnet only.
function normalizeSegwitV0(address){
 if(!/^bc1q[023456789acdefghjklmnpqrstuvwxyz]{37,57}$/.test(address)||![42,62].includes(address.length))return null;
 const alphabet='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
 const values=[...address.slice(3)].map(c=>alphabet.indexOf(c));
 if(values.some(v=>v<0)||values[0]!==0)return null;
 let chk=1;
 const generators=[0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3];
 for(const v of [3,3,0,2,3,...values]){
  const top=chk>>>25;
  chk=((chk&0x1ffffff)<<5)^v;
  for(let i=0;i<5;i++)if((top>>>i)&1)chk^=generators[i];
 }
 if(chk!==1)return null;
 let acc=0,bits=0;const program=[];
 for(const v of values.slice(1,-6)){
  acc=((acc<<5)|v)&4095;bits+=5;
  if(bits>=8){bits-=8;program.push((acc>>>bits)&255);}
 }
 if(bits>=5||((acc<<(8-bits))&255)!==0||![20,32].includes(program.length))return null;
 return {address,identity:'segwit-v0:'+Buffer.from(program).toString('hex')};
}

export function normalizePublicRecipient(asset,rail,address){
 if(typeof address!=='string'||address.length>100)return null;
 if(asset==='ETH'&&rail==='ethereum-mainnet'){
  if(!/^0x[0-9a-fA-F]{40}$/.test(address)||/^0x0{40}$/.test(address))return null;
  const lower=address.slice(2).toLowerCase();
  const hash=ethereumKeccak256(lower).slice(2);
  const checksum='0x'+[...lower].map((c,i)=>parseInt(hash[i],16)>=8?c.toUpperCase():c).join('');
  return address===checksum?{address:checksum,identity:'0x'+lower}:null;
 }
 if(['TON','USDT'].includes(asset)&&rail==='ton-mainnet'){
  if(!/^[A-Za-z0-9_-]{48}$/.test(address))return null;
  const bytes=Buffer.from(address,'base64url');
  if(bytes.length!==36||bytes.toString('base64url')!==address||![0x11,0x51].includes(bytes[0])||bytes[1]!==0||bytes.subarray(2,34).every(b=>b===0))return null;
  let crc=0;
  for(const byte of bytes.subarray(0,34)){
   crc^=byte<<8;
   for(let bit=0;bit<8;bit++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;
  }
  if(crc!==bytes.readUInt16BE(34))return null;
  return {address,identity:'0:'+bytes.subarray(2,34).toString('hex')};
 }
 if(asset==='BTC'&&rail==='bitcoin-mainnet'){
  // Native SegWit v0 and legacy P2PKH Mainnet.
  if(address.startsWith('bc1'))return normalizeSegwitV0(address);
  if(!/^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(address))return null;
  let n=0n;
  for(const ch of address)n=n*58n+BigInt(BASE58.indexOf(ch));
  const h=n.toString(16),body=Buffer.from(h.length%2?'0'+h:h,'hex');
  const leading=address.match(/^1+/)[0].length;
  const bytes=Buffer.concat([Buffer.alloc(leading),body]);
  if(bytes.length!==25||bytes[0]!==0||bytes.subarray(1,21).every(b=>b===0)||!hash256(hash256(bytes.subarray(0,21))).subarray(0,4).equals(bytes.subarray(21)))return null;
  return {address,identity:bytes.subarray(0,21).toString('hex')};
 }
 return null;
}

// For a future owner-authenticated private handler. Never accepts secrets,
// never asserts ownership, and never enables payment or transfers.
export function createRecipientCandidate(input,{existingRecipients=null}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw Error('invalid_recipient');
 const keys=Reflect.ownKeys(input);
 const allowed=['asset','rail','address','source'];
 const descriptors=Object.getOwnPropertyDescriptors(input);
 if(keys.length!==4||!keys.every(k=>allowed.includes(k)&&Object.hasOwn(descriptors[k],'value')))throw Error('invalid_recipient_fields');
 const {asset,rail,address,source}=input;
 if(!['keeper','trust_wallet','self_custody','bybit'].includes(source)||(source==='bybit'&&asset!=='BTC'))throw Error('unsupported_source');
 const result=normalizePublicRecipient(asset,rail,address);
 if(!result)throw Error('invalid_or_unsupported_address');
 if(existingRecipients!==null&&!Array.isArray(existingRecipients))throw Error('invalid_existing_recipients');
 const comparable=existingRecipients?.filter(item=>item?.rail===rail&&(item.asset===asset||rail==='ton-mainnet')).map(item=>{
  const normalized=normalizePublicRecipient(asset,rail,item.address);
  if(normalized)return normalized.identity;
  // Existing registries may store canonical Ethereum hex or TON raw form.
  if(asset==='ETH'&&typeof item.address==='string'&&/^0x[0-9a-fA-F]{40}$/.test(item.address))return item.address.toLowerCase();
  if(rail==='ton-mainnet'&&typeof item.address==='string'&&/^0:[0-9a-fA-F]{64}$/.test(item.address))return item.address.toLowerCase();
  return null;
 });
 const duplicate=comparable?.includes(result.identity)?true:comparable&&!comparable.includes(null)?false:null;
 const external=source==='bybit';
 return Object.freeze({
  asset,rail,address:result.address,source,
  status:external?'external_reference_unverified':duplicate?'existing_wallet_reference':'ownership_unverified',
  duplicateOfExisting:duplicate,ownershipVerified:false,paymentsEnabled:false,contributesToBalance:false
 });
}
