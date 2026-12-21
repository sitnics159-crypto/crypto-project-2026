import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createPersonalAddressProofs } from './personal-address-proofs.mjs';
import { DOMAIN, proofDigest } from '../commercial/ton-owner-proof.mjs';
const eth={asset:'ETH',rail:'ethereum-mainnet',address:'0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf',source:'self_custody'};
const raw='0:'+'ab'.repeat(32);
function friendly(){
 const buf=Buffer.alloc(36);buf[0]=0x11;Buffer.from(raw.slice(2),'hex').copy(buf,2);
 let crc=0;for(const byte of buf.subarray(0,34)){crc^=byte<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}
 buf.writeUInt16BE(crc,34);return buf.toString('base64url');
}
const ton={asset:'TON',rail:'ton-mainnet',address:friendly(),source:'keeper'};
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const trusted=publicKey.export({format:'der',type:'spki'}).subarray(-32);
function setup(){let now=1000;return {api:createPersonalAddressProofs({clock:()=>now,resolveTrustedTonKey:async a=>{assert.equal(a,raw);return trusted;},limit:2}),tick:n=>now+=n,tonProof:(payload)=>{const proof={payload,timestamp:now,domain:{value:DOMAIN,lengthBytes:Buffer.byteLength(DOMAIN)}};proof.signature=sign(null,proofDigest(raw,proof,{allowCandidate:true}),privateKey).toString('base64');return {address:raw,network:'-239',proof};}}}
test('personal TON proof rejects native ETH and direct token-specific challenge',()=>{
 const {api}=setup();assert.throws(()=>api.issue('a',eth,[]));assert.throws(()=>api.issue('a',{...ton,asset:'USDT'},[]));assert.throws(()=>api.issue('a',{...ton,source:'bybit'},[]));
});
test('existing address, unknown registry, external bitcoin and unsupported rail rejected',()=>{
 const {api}=setup();assert.throws(()=>api.issue('a',ton,[{asset:'USDT',rail:ton.rail,address:raw}]));assert.throws(()=>api.issue('a',ton,null));assert.throws(()=>api.issue('a',{...eth,asset:'BTC',source:'bybit'},[]));assert.throws(()=>api.issue('a',{...ton,rail:'tron-mainnet'},[]));
});
test('TON proof uses trusted key, exact recipient, network, session and one-use challenge',async()=>{
 const f=setup(),c=f.api.issue('a',ton,[]);assert.match(c.payload,/^435032303237544f[0-9a-f]{48}$/);
 const p=f.tonProof(c.payload);
 assert.equal((await f.api.verify('b','TON',p,[])).ownershipVerified,false);
 assert.equal((await f.api.verify('a','TON',{...p,network:'-3'},[])).ownershipVerified,false);
 assert.equal((await f.api.verify('a','TON',{...p,address:'0:'+'cd'.repeat(32)},[])).ownershipVerified,false);
 const out=await Promise.all([f.api.verify('a','TON',p,[]),f.api.verify('a','TON',p,[])]);
 assert.deepEqual(out.map(x=>x.ownershipVerified).sort(),[false,true]);assert.ok(out.every(x=>!x.financialActivation&&!x.persisted));
});
test('expired and changed registry fail closed; rejection does not activate payment',async()=>{
 const f=setup(),c=f.api.issue('a',ton,[]),p=f.tonProof(c.payload);
 assert.equal((await f.api.verify('a','TON',p,[{asset:'USDT',rail:ton.rail,address:raw}])).ownershipVerified,false);
 f.tick(301);assert.equal((await f.api.verify('a','TON',p,[])).ownershipVerified,false);
});
