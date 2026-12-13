import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {encryptBackup,decryptBackup} from './backup-crypto.mjs';
test('authenticated backup round trip and unique nonce',()=>{
 const key=randomBytes(32),data=randomBytes(4096),a=encryptBackup(data,key),b=encryptBackup(data,key);
 assert.deepEqual(decryptBackup(a,key),data);
 assert.notDeepEqual(a,b);
 assert.throws(()=>decryptBackup(a,randomBytes(32)));
 for(const i of [0,6,18,34,a.length-1]){
 const damaged=Buffer.from(a);damaged[i]^=1;
 assert.throws(()=>decryptBackup(damaged,key));
 }
 assert.throws(()=>decryptBackup(a.subarray(0,a.length-1),key));
 assert.throws(()=>encryptBackup(data,Buffer.alloc(31)));
});
