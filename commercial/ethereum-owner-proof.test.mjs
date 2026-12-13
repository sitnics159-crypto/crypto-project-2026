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
 assert.equal(ethereumProofMessage(input),'Crypto Project 2026 wallet ownership proof\nOrigin: https://crypto-project-2026.onrender.com\nChain ID: 1\nAddress: '+address+'\nNonce: '+'ab'.repeat(32)+'\nIssued At: 123');
 assert.throws(()=>ethereumProofMessage({...input,origin:'https://evil.invalid'}));
});
test('signature verifier fails closed for malformed or invalid signatures',()=>{
 assert.equal(verifyEthereumOwnerProof(address,'message','not-a-signature'),false);
 assert.equal(verifyEthereumOwnerProof(address,'message','0x'+'00'.repeat(65)),false);
 assert.equal(verifyEthereumOwnerProof('bad','message','0x'+'00'.repeat(65)),false);
});

test('Keccak-256 matches the Ethereum empty-input vector',()=>assert.equal(ethereumKeccak256(''),'0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'));

test('recovers the signer of a valid EIP-191 signature',()=>{
 const P=0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn,N=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
 const G={x:0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,y:0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n};
 const mod=(a,m)=>((a%m)+m)%m,pow=(a,n,m)=>{let r=1n;while(n){if(n&1n)r=r*a%m;a=a*a%m;n>>=1n;}return r;};
 const inv=(a,m)=>pow(mod(a,m),m-2n,m);
 const add=(a,b)=>{if(!a)return b;if(!b)return a;if(a.x===b.x&&mod(a.y+b.y,P)===0n)return null;const m=a.x===b.x?mod(3n*a.x*a.x*inv(2n*a.y,P),P):mod((b.y-a.y)*inv(b.x-a.x,P),P);const x=mod(m*m-a.x-b.x,P);return{x,y:mod(m*(a.x-x)-a.y,P)};};
 const mul=(k,p)=>{let r=null;while(k){if(k&1n)r=add(r,p);p=add(p,p);k>>=1n;}return r;};
 const message='Crypto Project 2026 proof vector';
 const digest=BigInt(ethereumKeccak256('\x19Ethereum Signed Message:\n'+Buffer.byteLength(message)+message));
 const privateKey=1n,k=2n,R=mul(k,G),r=R.x%N;
 let sigS=mod(inv(k,N)*(digest+r*privateKey),N),v=Number(R.y&1n);
 if(sigS>N/2n){sigS=N-sigS;v^=1;}
 const pad=n=>n.toString(16).padStart(64,'0');
 const signature='0x'+pad(r)+pad(sigS)+(27+v).toString(16).padStart(2,'0');
 const pub=Buffer.from(pad(G.x)+pad(G.y),'hex');
 const expected='0x'+ethereumKeccak256(pub).slice(-40);
 assert.equal(verifyEthereumOwnerProof(expected,message,signature),true);
 assert.equal(verifyEthereumOwnerProof(address,message,signature),false);
});

test('production challenge accepts only the designated owner address',()=>{
 const expected='0x1ce523917948e0e617da385d3c3ba9dd21ceb350';
 const api=createEthereumSessionChallenge({expectedAddress:expected});
 assert.throws(()=>api.issue('session',address));
 assert.equal(typeof api.issue('session',expected).message,'string');
});
