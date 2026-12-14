import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {OWNER,DOMAIN,proofDigest} from './ton-owner-proof.mjs';
import {createTonSessionChallenge} from './ton-session-challenge.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const key=publicKey.export({format:'der',type:'spki'}).subarray(-32);
function fixture(){let now=1000;const store=createTonSessionChallenge({resolveTrustedKey:async()=>key,clock:()=>now,limit:2});return {store,advance:n=>now+=n,proof:payload=>{const proof={payload,timestamp:now,domain:{value:DOMAIN,lengthBytes:Buffer.byteLength(DOMAIN)}};proof.signature=sign(null,proofDigest(OWNER,proof),privateKey).toString('base64');return {address:OWNER,network:'-239',proof};}};}
test('valid proof consumed once, bound to session',async()=>{const f=fixture(),p=f.proof(f.store.issue('a').payload);assert.equal(await f.store.verify('b',p),false);assert.equal(await f.store.verify('a',p),true);assert.equal(await f.store.verify('a',p),false);});
test('concurrent replay accepted at most once',async()=>{const f=fixture(),p=f.proof(f.store.issue('a').payload);assert.deepEqual((await Promise.all([f.store.verify('a',p),f.store.verify('a',p)])).sort(),[false,true]);});
test('expiry and reissue invalidate old challenge',async()=>{const f=fixture(),p=f.proof(f.store.issue('a').payload);f.advance(301);assert.equal(await f.store.verify('a',p),false);const old=f.proof(f.store.issue('a').payload);f.store.issue('a');assert.equal(await f.store.verify('a',old),false);});
test('bounded pending challenges',()=>{const f=fixture();f.store.issue('a');f.store.issue('b');assert.throws(()=>f.store.issue('c'));f.advance(301);assert.doesNotThrow(()=>f.store.issue('c'));});

test('candidate verification requires opt-in, correct key, session and single use',async()=>{const address='0:'+'a'.repeat(64);const store=createTonSessionChallenge({allowCandidate:true,resolveTrustedKey:async a=>{assert.equal(a,address);return key;},clock:()=>1000});const proof={payload:store.issue('a').payload,timestamp:1000,domain:{value:DOMAIN,lengthBytes:Buffer.byteLength(DOMAIN)}};proof.signature=sign(null,proofDigest(address,proof,{allowCandidate:true}),privateKey).toString('base64');const input={address,network:'-239',proof};assert.equal(await store.verify('b',input),false);assert.equal(await store.verify('a',{...input,proof:{...proof,signature:Buffer.alloc(64).toString('base64')}}),false);assert.equal(await store.verify('a',input),true);assert.equal(await store.verify('a',input),false);assert.throws(()=>proofDigest(address,proof));});
