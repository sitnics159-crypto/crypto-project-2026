import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canRetireKey} from './backup-retention.mjs';
test('retirement requires complete inventory without references',()=>{
 const input={keyId:'v1',activeId:'v2',inventoryComplete:true,archives:[{keyId:'v2'}]};
 assert.equal(canRetireKey(input),true);
 for(const change of [{inventoryComplete:false},{activeId:'v1'},{archives:[{keyId:'v1'}]},{archives:[{}]},{archives:null},{activeId:''}])assert.equal(canRetireKey({...input,...change}),false);
 assert.equal(canRetireKey(),false);
});
