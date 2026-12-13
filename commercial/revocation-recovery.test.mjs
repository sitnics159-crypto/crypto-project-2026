import {test} from 'node:test';
import assert from 'node:assert/strict';
import {revocationRecoveryReady} from './revocation-recovery.mjs';
test('restoration requires current independent revocation checkpoint',()=>{
 const now=1000000,id='00000000-0000-4000-8000-000000000041';
 const c={authenticated:true,complete:true,verifiedAt:now,sequence:2n,revokedKeyIds:[id]};
 const r={complete:true,sequence:2n,revokedKeyIds:[id]};
 assert.equal(revocationRecoveryReady(c,r,now),true);
 for(const patch of [{sequence:1n},{revokedKeyIds:[]},{complete:false},{revokedKeyIds:[id,id]}])assert.equal(revocationRecoveryReady(c,{...r,...patch},now),false);
 for(const patch of [{authenticated:false},{complete:false},{verifiedAt:now-300001},{verifiedAt:now+1}])assert.equal(revocationRecoveryReady({...c,...patch},r,now),false);
 assert.equal(revocationRecoveryReady(null,r,now),false);
});
