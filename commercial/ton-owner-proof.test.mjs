import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,sign} from 'node:crypto';
import {OWNER,DOMAIN,proofDigest,issueChallenge,verifyOwnerProof} from './ton-owner-proof.mjs';
test('valid proof, replay, wrong session/network/domain, altered signature and expiry',async()=>{
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const key=publicKey.export({format:'der',type:'spki'}).subarray(-32);
 const payload=issueChallenge(),now=1800000000,challenge={sessionId:'owner-session',payload,issuedAt:now};
 const proof={domain:{value:DOMAIN,lengthBytes:Buffer.byteLength(DOMAIN)},timestamp:now,payload};
 proof.signature=sign(null,proofDigest(OWNER,proof),privateKey).toString('base64');
 const request={address:OWNER,network:'-239',proof};
 let used=false;const opts={sessionId:'owner-session',challenge,now,resolveTrustedKey:async()=>key,consumeChallenge:async()=>{if(used)return false;used=true;return true;}};
 assert.equal(await verifyOwnerProof({...request,network:'-3'},opts),false);
 assert.equal(await verifyOwnerProof(request,{...opts,sessionId:'other'}),false);
 assert.equal(await verifyOwnerProof(request,{...opts,now:now+301}),false);
 assert.equal(await verifyOwnerProof({...request,proof:{...proof,domain:{value:'other',lengthBytes:5}}},opts),false);
 assert.equal(await verifyOwnerProof({...request,proof:{...proof,signature:Buffer.alloc(64).toString('base64')}},opts),false);
 assert.equal(await verifyOwnerProof(request,{...opts,resolveTrustedKey:undefined}),false);
 assert.equal(await verifyOwnerProof(request,opts),true);
 assert.equal(await verifyOwnerProof(request,opts),false);
});
