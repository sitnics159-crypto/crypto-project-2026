import test from 'node:test';
import assert from 'node:assert/strict';
import {createBitcoinProofChallenges} from './bitcoin-proof-challenges.mjs';
const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
test('challenge is scoped to configured address and session',()=>{
 let now=1000;
 const service=createBitcoinProofChallenges({configuredAddress:address,clock:()=>now});
 assert.throws(()=>service.issue('a','wrong'));
 const first=service.issue('a',address);
 const second=service.issue('a',address);
 assert.notEqual(first.message,second.message);
 assert.equal(service.verify('b',address,'AgA='),false);
 assert.equal(service.verify('a',address,'AgA='),false);
 assert.equal(service.verify('a',address,'AgA='),false);
 const third=service.issue('a',address);
 now=third.expiresAt;
 assert.equal(service.verify('a',address,'AgA='),false);
});

import {createBitcoinDevicePairing} from './bitcoin-proof-challenges.mjs';
test('phone handoff code grants only single signing challenge, no owner session, and expires',()=>{
 let now=1000;
 const service=createBitcoinDevicePairing({configuredAddress:address,clock:()=>now});
 assert.throws(()=>service.start('owner','wrong'));
 const first=service.start('owner',address);assert.match(first.code,/^[a-f0-9]{24}$/);
 const challenge=service.lookup(first.code);assert.equal(challenge.address,address);assert.equal(challenge.expiresAt,first.expiresAt);assert.equal(challenge.session,undefined);
 assert.equal(service.finish('other',first.code).status,'unavailable');
 assert.equal(service.finish('owner',first.code).status,'pending');
 assert.equal(service.submit(first.code,'AgA='),false);assert.equal(service.lookup(first.code),null);
 assert.equal(service.finish('owner',first.code).status,'rejected');
 assert.equal(service.finish('owner',first.code).status,'unavailable');
 const second=service.start('owner',address);const next=service.start('owner',address);
 assert.notEqual(second.code,next.code);assert.equal(service.lookup(second.code),null);
 now=next.expiresAt;assert.equal(service.lookup(next.code),null);assert.equal(service.finish('owner',next.code).status,'unavailable');
});

import {createHash,createECDH,createPrivateKey,sign as signFixture} from 'node:crypto';
test('valid test-only BIP322 witness crosses phone handoff and can be consumed only by the initiating session',()=>{
 // Public secp256k1 generator test fixture, never a user or production key.
 const secret=Buffer.alloc(32);secret[31]=1;
 const ecdh=createECDH('secp256k1');ecdh.setPrivateKey(secret);
 const pub=ecdh.getPublicKey(null,'compressed'),xy=ecdh.getPublicKey(null,'uncompressed');
 const key=createPrivateKey({format:'jwk',key:{kty:'EC',crv:'secp256k1',d:secret.toString('base64url'),x:xy.subarray(1,33).toString('base64url'),y:xy.subarray(33).toString('base64url')}});
 const h=s=>Buffer.from(s,'hex'),z=n=>Buffer.alloc(n),cat=(...x)=>Buffer.concat(x),sha=b=>createHash('sha256').update(b).digest(),dsha=b=>sha(sha(b));
 const program=createHash('ripemd160').update(sha(pub)).digest(),tag=sha(Buffer.from('BIP0322-signed-message'));
 const service=createBitcoinDevicePairing({configuredAddress:address}),pair=service.start('owner-session',address);
 const challenge=service.lookup(pair.code),msg=sha(cat(tag,tag,Buffer.from(challenge.message)));
 const spend=cat(z(4),h('01'),z(32),h('ffffffff220020'),msg,z(4),h('01'),z(8),h('160014'),program,z(4)),outpoint=cat(dsha(spend),z(4));
 const preimage=cat(z(4),dsha(outpoint),dsha(z(4)),outpoint,h('1976a914'),program,h('88ac'),z(8),z(4),dsha(cat(z(8),h('016a'))),z(4),h('01000000'));
 const raw=signFixture('sha256',sha(preimage),{key,dsaEncoding:'ieee-p1363'}),order=BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
 const r=BigInt('0x'+raw.subarray(0,32).toString('hex'));let n=BigInt('0x'+raw.subarray(32).toString('hex'));if(n>order/2n)n=order-n;
 const integer=v=>{let x=v.toString(16);if(x.length%2)x='0'+x;let b=h(x);if(b[0]&128)b=cat(z(1),b);return cat(Buffer.from([2,b.length]),b);};
 const ints=cat(integer(r),integer(n)),der=cat(Buffer.from([48,ints.length]),ints);
 const witness=cat(Buffer.from([2,der.length+1]),der,Buffer.from([1,33]),pub).toString('base64');
 assert.equal(service.submit(pair.code,witness),true);
 assert.equal(service.lookup(pair.code),null);
 assert.equal(service.submit(pair.code,witness),false);
 assert.equal(service.finish('other-session',pair.code).status,'unavailable');
 const finished=service.finish('owner-session',pair.code);
 assert.equal(finished.status,'verified');assert.equal(finished.proof.asset,'BTC');assert.equal(finished.proof.address,address);assert.match(finished.proof.challengeDigest,/^[a-f0-9]{64}$/);
 assert.equal(service.finish('owner-session',pair.code).status,'unavailable');
});
