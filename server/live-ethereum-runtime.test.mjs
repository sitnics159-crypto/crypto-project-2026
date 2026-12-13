import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pollEthereum} from './live-ethereum-runtime.mjs';
test('poll only selects reserved pending invoices for configured recipient',async()=>{
 const recipient='0x'+'a'.repeat(40);
 const seen=[];
 const pool={query:async(sql,args)=>{
  assert.deepEqual(args,[recipient]);
  assert.match(sql,/r\.recipient=\$1/);
  assert.match(sql,/i\.status='pending'/);
  assert.match(sql,/NOT EXISTS/);
  return {rows:[{invoice_id:'one'},{invoice_id:'two'}]};
 }};
 await pollEthereum(pool,recipient,async(p,id)=>{assert.equal(p,pool);seen.push(id);});
 assert.deepEqual(seen,['one','two']);
});
