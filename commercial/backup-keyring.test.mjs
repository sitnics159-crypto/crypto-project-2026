import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {sealBackup,openBackup} from './backup-keyring.mjs';
test('rotation retains access to old archives without using old key for new archives',()=>{
 const keys=new Map([['v1',randomBytes(32)],['v2',randomBytes(32)]]),data=Buffer.from('sandbox');
 const old=sealBackup(data,keys,'v1'),fresh=sealBackup(data,keys,'v2');
 assert.deepEqual(openBackup(old,keys),data);
 assert.deepEqual(openBackup(fresh,keys),data);
 const current=new Map([['v2',keys.get('v2')]]);
 assert.throws(()=>openBackup(old,current));
 assert.deepEqual(openBackup(fresh,current),data);
 const changed=Buffer.from(old);changed[2]=50;
 assert.throws(()=>openBackup(changed,keys));
 assert.throws(()=>sealBackup(data,keys,'unknown'));
 const alias=new Map([['v1',keys.get('v1')],['v2',keys.get('v1')]]);
 assert.throws(()=>openBackup(changed,alias));
});
