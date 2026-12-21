import test from 'node:test';
import assert from 'node:assert/strict';
import {readPersonalCryptoBalance} from './personal-crypto-balance.mjs';
import {USDT_MASTER} from '../wallet/ton-preview.mjs';
const base={ownershipVerified:true,scope:'personal_wallet_ownership_only',financialActivation:false};
const eth={...base,asset:'ETH',rail:'ethereum-mainnet',address:'0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf'};
const raw='0:'+'ab'.repeat(32);
const buf=Buffer.alloc(36);buf[0]=0x11;Buffer.from(raw.slice(2),'hex').copy(buf,2);
let crc=0;for(const b of buf.subarray(0,34)){crc^=b<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}buf.writeUInt16BE(crc,34);
const ton={...base,asset:'USDT',rail:'ton-mainnet',address:buf.toString('base64url')};
test('unverified proof never queries external balances',async()=>{
 let calls=0;const r=await readPersonalCryptoBalance({...eth,ownershipVerified:false},{fetcher:async()=>{calls++;}});
 assert.equal(calls,0);assert.equal(r.amount,null);
});
test('ETH exact public address and precise atomic values; malformed or wrong address fails closed',async()=>{
 const read=(hash,coin_balance)=>readPersonalCryptoBalance(eth,{fetcher:async url=>{assert.match(url,/^https:\/\/eth\.blockscout\.com\/api\/v2\/addresses\//);return Response.json({hash,coin_balance});}});
 let r=await read(eth.address,'1250000000000000000');assert.equal(r.amount,'1.25');assert.equal(r.contributesToBalance,false);
 assert.equal((await read(eth.address,'0')).amount,'0');assert.equal((await read('0x123','1')).amount,null);assert.equal((await read(eth.address,'-1')).amount,null);
});
test('TON USDT requires one matching owner and master; no row is not zero',async()=>{
 const read=rows=>readPersonalCryptoBalance(ton,{fetcher:async url=>{assert.equal(new URL(url).searchParams.get('owner_address'),raw);return Response.json({jetton_wallets:rows});}});
 const row={owner:raw,jetton:USDT_MASTER,balance:'1234567'};
 assert.equal((await read([row])).amount,'1.234567');assert.equal((await read([])).amount,null);assert.equal((await read([row,row])).amount,null);assert.equal((await read([{...row,jetton:raw}])).amount,null);
});
