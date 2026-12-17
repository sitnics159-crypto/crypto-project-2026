import test from 'node:test';
import assert from 'node:assert/strict';
import {createTronSessionChallenge} from './tron-owner-proof.mjs';
import {ethereumKeccak256,recoverAddress} from './ethereum-owner-proof.mjs';
import {TRON_OWNER as OWNER} from '../wallet/tron-signing.mjs';
import {OWNER as READ_ONLY_OWNER} from '../wallet/tron-preview.mjs';
function signWithPublicTestScalar(message){
 const N=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
 const r=0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
 // Fixed public test-only private scalar and nonce = 1. Never a real wallet.
 const digest=BigInt(ethereumKeccak256('\x19TRON Signed Message:\n'+Buffer.byteLength(message)+message));
 let s=(digest+r)%N,v=27;if(s>N/2n){s=N-s;v=28;}
 return '0x'+r.toString(16).padStart(64,'0')+s.toString(16).padStart(64,'0')+v.toString(16);
}
test('known synthetic secp256k1 key verifies with TRON TIP-191 prefix, not Ethereum',()=>{
 const message='Crypto Project 2026 synthetic TRON test';
 const sig=signWithPublicTestScalar(message);
 assert.equal(recoverAddress(message,sig,'TRON'),'0x7e5f4552091a69125d5dfcb7b8c2659029395bdf');
 assert.notEqual(recoverAddress(message,sig,'Ethereum'),'0x7e5f4552091a69125d5dfcb7b8c2659029395bdf');
});
test('TRON challenge is address-bound, session-bound and expires',()=>{
 let now=1000;const c=createTronSessionChallenge({clock:()=>now});
 const fresh=c.issue('owner-a',OWNER);assert.equal(fresh.expiresAt,1300);
 assert.match(fresh.message,/Network: TRON Mainnet/);
 assert.throws(()=>c.issue('owner-a','wrong'));
 assert.notEqual(OWNER,READ_ONLY_OWNER);
 assert.throws(()=>c.issue('owner-a',READ_ONLY_OWNER));
 assert.equal(c.verify('owner-b',{address:OWNER,signature:'0x'+'00'.repeat(65)}),false);
 assert.equal(c.verify('owner-a',{address:'wrong',signature:'0x'+'00'.repeat(65)}),false);
 now=1300;assert.equal(c.verify('owner-a',{address:OWNER,signature:'0x'+'00'.repeat(65)}),false);
});

test('Keeper TRON challenge rejects both superseded owner addresses',()=>{
 const c=createTronSessionChallenge({clock:()=>1000});
 assert.equal(OWNER,'TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E');
 for(const old of ['TWkj6SsMfWTaLiitTUEfjK2hjzJEAQfwnS','TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM'])assert.throws(()=>c.issue('owner-a',old),/Invalid challenge/);
 assert.match(c.issue('owner-a',OWNER).message,/Address: TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E/);
});

test('expired challenges free capacity at the exact 300 second boundary',()=>{
 let now=1000;const c=createTronSessionChallenge({clock:()=>now});
 for(let i=0;i<128;i++)c.issue('owner-'+i,OWNER);
 now=1299;assert.throws(()=>c.issue('other',OWNER),/Capacity/);
 now=1300;assert.doesNotThrow(()=>c.issue('other',OWNER));
});

test('a valid TIP-191 signature from a different key cannot confirm the configured Keeper address',()=>{
 const c=createTronSessionChallenge({clock:()=>1000});
 const fresh=c.issue('owner-a',OWNER);
 const signature=signWithPublicTestScalar(fresh.message);
 assert.equal(recoverAddress(fresh.message,signature,'TRON'),'0x7e5f4552091a69125d5dfcb7b8c2659029395bdf');
 assert.equal(c.verify('owner-a',{address:OWNER,signature}),false);
});
