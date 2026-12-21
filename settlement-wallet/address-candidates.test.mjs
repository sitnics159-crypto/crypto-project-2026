import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecipientCandidate,normalizePublicRecipient} from './address-candidates.mjs';
const eth='0x52908400098527886E0F7030069857D2E4169EE7';
const btc='1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
function ton(tag=0x51){
 const b=Buffer.alloc(36,7);b[0]=tag;b[1]=0;let crc=0;
 for(const byte of b.subarray(0,34)){crc^=byte<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):crc<<1)&0xffff;}
 b.writeUInt16BE(crc,34);return b.toString('base64url');
}
const e={asset:'ETH',rail:'ethereum-mainnet',address:eth,source:'keeper'};
test('valid public recipient formats are accepted without ownership assertion',()=>{
 for(const input of [e,{asset:'USDT',rail:'ton-mainnet',address:ton(),source:'trust_wallet'},{asset:'BTC',rail:'bitcoin-mainnet',address:btc,source:'self_custody'}]){
  const result=createRecipientCandidate(input);
  assert.equal(result.status,'ownership_unverified');assert.equal(result.duplicateOfExisting,null);assert.equal(result.ownershipVerified,false);assert.equal(result.paymentsEnabled,false);assert.equal(result.contributesToBalance,false);
 }
});
test('checksum failures, wrong networks and unsupported address formats fail closed',()=>{
 for(const input of [{...e,address:eth.replace('E','e')},{...e,rail:'sepolia'},{asset:'USDT',rail:'ton-mainnet',address:ton(0xd1),source:'trust_wallet'},{asset:'USDT',rail:'ton-mainnet',address:ton().slice(0,-1)+'_',source:'trust_wallet'},{asset:'BTC',rail:'bitcoin-mainnet',address:btc.slice(0,-1)+'U',source:'self_custody'},{asset:'BTC',rail:'bitcoin-testnet',address:btc,source:'self_custody'}])assert.throws(()=>createRecipientCandidate(input));
});
test('existing recipients match across TON bounce variants and remain unverified',()=>{
 const input={asset:'USDT',rail:'ton-mainnet',address:ton(0x51),source:'trust_wallet'};
 const c=createRecipientCandidate(input,{existingRecipients:[{...input,address:ton(0x11)}]});
 assert.equal(c.duplicateOfExisting,true);assert.equal(c.status,'existing_wallet_reference');assert.equal(c.paymentsEnabled,false);
 assert.equal(normalizePublicRecipient(input.asset,input.rail,ton(0x11)).identity,normalizePublicRecipient(input.asset,input.rail,ton(0x51)).identity);
});
test('Bybit is external reference, not a self-controlled BTC wallet',()=>{
 const c=createRecipientCandidate({asset:'BTC',rail:'bitcoin-mainnet',address:btc,source:'bybit'});
 assert.equal(c.status,'external_reference_unverified');assert.equal(c.paymentsEnabled,false);assert.equal(c.contributesToBalance,false);
 assert.throws(()=>createRecipientCandidate({...e,source:'bybit'}));
});
test('extra secret-bearing or self-verification fields are rejected',()=>{
 for(const key of ['seed','privateKey','ownershipVerified','password'])assert.throws(()=>createRecipientCandidate({...e,[key]:'fixture'}),{message:'invalid_recipient_fields'});
});

test('canonical existing-address records detect duplicate and unknown comparisons safely',()=>{
 assert.equal(createRecipientCandidate(e,{existingRecipients:[{...e,address:eth.toLowerCase()}]}).duplicateOfExisting,true);
 assert.equal(createRecipientCandidate(e,{existingRecipients:[{...e,address:'unsupported'}]}).duplicateOfExisting,null);
});

 test('native TON and TON token owners are the same canonical identity',()=>{
 const input={asset:'TON',rail:'ton-mainnet',address:ton(0x51),source:'keeper'};
 assert.equal(createRecipientCandidate(input,{existingRecipients:[{asset:'USDT',rail:'ton-mainnet',address:ton(0x11)}]}).duplicateOfExisting,true);
 assert.equal(createRecipientCandidate(input,{existingRecipients:[{asset:'USDT',rail:'ton-mainnet',address:'malformed'}]}).duplicateOfExisting,null);
 assert.equal(createRecipientCandidate(input,{existingRecipients:[]}).duplicateOfExisting,false);
 });
