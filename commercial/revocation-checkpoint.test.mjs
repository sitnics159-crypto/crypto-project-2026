import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {verifyRevocationCheckpoint as check} from './revocation-checkpoint.mjs';
test('independent checkpoint signature and sequence are required',()=>{
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const now=1000000,id='00000000-0000-4000-8000-000000000041';
 const c={sequence:2n,issuedAt:now,complete:true,revokedKeyIds:[id]};
 const r={sequence:2n,complete:true,revokedKeyIds:[id]};
 const trust={minimumSequence:2n,publicKeyPem:publicKey.export({type:'spki',format:'pem'})};
 const sig=sign(null,Buffer.from(JSON.stringify(['CP2026:sandbox:revocations:v1','2',now,true,[id]])),privateKey);
 assert.equal(check(c,sig,trust,r,now),true);
 assert.equal(check({...c,revokedKeyIds:[]},sig,trust,r,now),false);
 assert.equal(check(c,sig,{...trust,minimumSequence:3n},r,now),false);
 assert.equal(check(c,sig,trust,{...r,revokedKeyIds:[]},now),false);
 assert.equal(check(c,sig,trust,r,now+300001),false);
 assert.equal(check(c,Buffer.alloc(64),trust,r,now),false);
});
