import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approvalAuthReady} from './approval-auth.mjs';
test('approval requires fresh bound verified evidence',()=>{
 const now=1000000,r={actorId:'reviewer',sessionId:'session',challengeId:'challenge',approvalDigest:'a'.repeat(64)};
 const e={...r,verified:true,method:'webauthn',userVerified:true,consumed:false,verifiedAt:now-100};
 assert.equal(approvalAuthReady(e,r,now),true);
 for(const p of [{verified:false},{userVerified:false},{method:'password'},{consumed:true},{verifiedAt:now-300001},{verifiedAt:now+1},{actorId:'other'},{sessionId:'other'},{challengeId:'other'},{approvalDigest:'b'.repeat(64)}])assert.equal(approvalAuthReady({...e,...p},r,now),false);
 assert.equal(approvalAuthReady(null,r,now),false);
});
