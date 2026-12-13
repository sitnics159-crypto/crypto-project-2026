import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcileRecovery} from './recovery-controller.mjs';
test('unavailable source leaves gate closed',async()=>{
 let open=true;
 const adapter={block:async()=>{open=false;},withFinancialLock:async()=>{throw Error('unexpected');}};
 assert.equal(await reconcileRecovery(adapter,{readAuthenticated:async()=>{throw Error('unavailable');}}),false);
 assert.equal(open,false);
});
