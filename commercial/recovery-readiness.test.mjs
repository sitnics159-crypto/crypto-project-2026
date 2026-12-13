import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recoveryReady} from './recovery-readiness.mjs';
test('recovery readiness fails closed',()=>{
 const now=1000000000,s={walArchiving:true,independentStorage:true,restoreVerified:true,synchronousDurability:true,lastArchiveAt:now-1000,lastRestoreAt:now-1000};
 assert.equal(recoveryReady(s,now),true);
 for(const patch of [{walArchiving:false},{independentStorage:false},{restoreVerified:false},{synchronousDurability:false},{lastArchiveAt:now-300001},{lastRestoreAt:now-604800001},{lastArchiveAt:now+1},{lastArchiveAt:null}])assert.equal(recoveryReady({...s,...patch},now),false);
 assert.equal(recoveryReady(null,now),false);
});
