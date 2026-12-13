import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {approvalDigest} from './approval-digest.mjs';
import {verifyApprovalSignature} from './approval-signature.mjs';
test('sandbox signature authenticates exact approval',()=>{
 const p={periodId:'2026-11',preparedBy:'a',reviewerId:'b',sessionId:'s',challengeId:'c',revenueCents:1000n,expenseCents:200n,taxCents:100n};
 const k=generateKeyPairSync('ed25519'),other=generateKeyPairSync('ed25519');
 const c={active:true,reviewerId:'b',publicKeyPem:k.publicKey.export({type:'spki',format:'pem'})};
 const sig=sign(null,Buffer.from('CP2026:sandbox:approval-signature:v1:'+approvalDigest(p)),k.privateKey);
 assert.equal(verifyApprovalSignature(p,sig,c),true);
 for(const field of Object.keys(p))assert.equal(verifyApprovalSignature({...p,[field]:typeof p[field]==='bigint'?p[field]+1n:p[field]+'x'},sig,c),false);
 const damaged=Buffer.from(sig);damaged[0]^=1;
 assert.equal(verifyApprovalSignature(p,damaged,c),false);
 assert.equal(verifyApprovalSignature(p,sig,{...c,active:false}),false);
 assert.equal(verifyApprovalSignature(p,sig,{...c,publicKeyPem:other.publicKey.export({type:'spki',format:'pem'})}),false);
 assert.equal(verifyApprovalSignature(p,sig.subarray(1),c),false);
});
