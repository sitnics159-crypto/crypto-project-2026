import test from 'node:test';
import assert from 'node:assert/strict';
import {createEthereumSessionChallenge,ethereumProofMessage,ethereumKeccak256,verifyEthereumOwnerProof} from '../commercial/ethereum-owner-proof.mjs';

const address='0x'+'12'.repeat(20);
test('Ethereum proof challenge is session-bound, address-bound, one-use and expires',()=>{
 let now=1000;const api=createEthereumSessionChallenge({clock:()=>now});
 const issued=api.issue('session-a',address);
 assert.equal(issued.expiresAt,1300);
 assert.match(issued.message,/Crypto Project 2026 wallet ownership proof/);
 assert.equal(api.verify('session-b',{address,signature:'0x'+'00'.repeat(65)}),false);
 assert.equal(api.verify('session-a',{address:'0x'+'34'.repeat(20),signature:'0x'+'00'.repeat(65)}),false);
 assert.equal(api.verify('session-a',{address,signature:'0x'+'00'.repeat(65)}),false);
 now=1301;assert.equal(api.verify('session-a',{address,signature:'0x'+'00'.repeat(65)}),false);
});
test('challenge rejects non-mainnet origin, malformed addresses and oversized session identifiers',()=>{
 assert.throws(()=>createEthereumSessionChallenge({origin:'https://example.invalid'}));
 const api=createEthereumSessionChallenge();
 assert.throws(()=>api.issue('session','not-an-address'));
 assert.throws(()=>api.issue('x'.repeat(256),address));
});
test('proof message has a deterministic strict format',()=>{
 const input={origin:'https://crypto-project-2026.onrender.com',address,nonce:'ab'.repeat(32),issuedAt:123};
 assert.equal(ethereumProofMessage(input),'Crypto Project 2026 wallet ownership proof\nOrigin: https://crypto-project-2026.onrender.com\nAddress: '+address+'\nNonce: '+'ab'.repeat(32)+'\nIssued At: 123');
 assert.throws(()=>ethereumProofMessage({...input,origin:'https://evil.invalid'}));
});
test('signature verifier fails closed for malformed or invalid signatures',()=>{
 assert.equal(verifyEthereumOwnerProof(address,'message','not-a-signature'),false);
 assert.equal(verifyEthereumOwnerProof(address,'message','0x'+'00'.repeat(65)),false);
 assert.equal(verifyEthereumOwnerProof('bad','message','0x'+'00'.repeat(65)),false);
});

test('Keccak-256 matches the Ethereum empty-input vector',()=>assert.equal(ethereumKeccak256(''),'0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'));
