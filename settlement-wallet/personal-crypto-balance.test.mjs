import test from 'node:test';
import assert from 'node:assert/strict';
import {readPersonalCryptoBalance} from './personal-crypto-balance.mjs';
import {USDT_MASTER} from '../wallet/ton-preview.mjs';
const base={ownershipVerified:true,scope:'personal_wallet_ownership_only',financialActivation:false};
const raw='0:'+'ab'.repeat(32);
const buf=Buffer.alloc(36);buf[0]=0x11;Buffer.from(raw.slice(2),'hex').copy(buf,2);
let crc=0;for(const b of buf.subarray(0,34)){crc^=b<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}buf.writeUInt16BE(crc,34);
const ton={...base,asset:'TON',rail:'ton-mainnet',address:buf.toString('base64url')};
const account={address:raw,status:'active',balance:'1250000000'};
const token={owner:raw,jetton:USDT_MASTER,balance:'1234567'};
const fixture=(accounts=[account],jetton_wallets=[token])=>async url=>{
 const u=new URL(url);assert.equal(u.origin,'https://toncenter.com');
 if(u.pathname==='/api/v3/accountStates'){assert.equal(u.searchParams.get('address'),raw);return Response.json({accounts});}
 assert.equal(u.pathname,'/api/v3/jetton/wallets');assert.equal(u.searchParams.get('owner_address'),raw);assert.equal(u.searchParams.get('jetton_address'),USDT_MASTER);return Response.json({jetton_wallets});
};
test('unverified or wrong-network proof never queries any external balance',async()=>{
 let calls=0;for(const p of [{...ton,ownershipVerified:false},{...ton,asset:'ETH',rail:'ethereum-mainnet'},{...ton,asset:'USDT'}]){
 const r=await readPersonalCryptoBalance(p,{fetcher:async()=>{calls++;}});assert.ok(r.every(x=>x.amount===null));
 }assert.equal(calls,0);
});
test('one TON proof reads exact TON and USDT addresses and amounts, no ETH balance or ledger contribution',async()=>{
 const r=await readPersonalCryptoBalance(ton,{fetcher:fixture()});assert.deepEqual(r.map(x=>[x.asset,x.amount]),[['TON','1.25'],['USDT','1.234567']]);assert.ok(r.every(x=>x.contributesToBalance===false));
});
test('wrong owners, fake jettons, multiple rows, malformed amounts and no rows fail closed independently',async()=>{
 const read=async(a,j)=>(await readPersonalCryptoBalance(ton,{fetcher:fixture(a,j)})).map(x=>x.amount);
 assert.deepEqual(await read([{...account,balance:'0'}],[]),['0',null]);
 assert.deepEqual(await read([{...account,address:'0:'+'cd'.repeat(32)}],[token]),[null,'1.234567']);
 assert.deepEqual(await read([account],[{...token,jetton:raw}]),['1.25',null]);
 assert.deepEqual(await read([account,account],[token,token]),[null,null]);
 assert.deepEqual(await read([{...account,balance:'-1'}],[{...token,balance:'bad'}]),[null,null]);
});
