import test from 'node:test';
import assert from 'node:assert/strict';
import {createTronSessionChallenge} from './tron-owner-proof.mjs';
import {ethereumKeccak256,recoverAddress} from './ethereum-owner-proof.mjs';
import {TRON_OWNER as OWNER} from '../wallet/tron-signing.mjs';
import {OWNER as READ_ONLY_OWNER} from '../wallet/tron-preview.mjs';
test('known synthetic secp256k1 key verifies with TRON TIP-191 prefix, not Ethereum',()=>{
 const N=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
 const r=0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
 const message='Crypto Project 2026 synthetic TRON test';
 // Fixed public test-only private scalar and nonce = 1. Never a real wallet.
 const digest=BigInt(ethereumKeccak256('\x19TRON Signed Message:\n'+Buffer.byteLength(message)+message));
 let s=(digest+r)%N,v=27;if(s>N/2n){s=N-s;v=28;}
 const sig='0x'+r.toString(16).padStart(64,'0')+s.toString(16).padStart(64,'0')+v.toString(16);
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

test('manual handoff is short-lived, session bound, and cannot verify a fake signature',()=>{
 let now=1000;const c=createTronSessionChallenge({clock:()=>now});
 const first=c.issue('owner-a',OWNER),second=c.issue('owner-b',OWNER);
 assert.match(first.code,/^[0-9a-f]{16}$/);assert.notEqual(first.code,second.code);
 assert.equal(first.code,/Nonce: ([0-9a-f]{16})/.exec(first.message)[1]);
 assert.deepEqual(c.lookup(first.code),{message:first.message,expiresAt:first.expiresAt});
 assert.equal(c.lookup('bad'),null);
 const invalid='0x'+'00'.repeat(65);
 assert.equal(c.submit(first.code,'not a signature'),false);
 assert.equal(c.submit(first.code,invalid),true);
 assert.equal(c.submitted('owner-b',first.code),null);
 assert.equal(c.submitted('owner-a',first.code),invalid);
 assert.equal(c.verify('owner-a',{address:OWNER,signature:invalid}),false);
 const replacement=c.issue('owner-a',OWNER);assert.equal(c.lookup(first.code),null);
 now=1300;assert.equal(c.lookup(replacement.code),null);assert.equal(c.submit(replacement.code,invalid),false);
 assert.equal(c.submitted('owner-a',replacement.code),null);
});
