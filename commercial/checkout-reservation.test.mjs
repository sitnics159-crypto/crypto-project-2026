import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reserveCheckout} from './checkout-reservation.mjs';
const input={userId:'00000000-0000-4000-8000-000000000001',invoiceId:'00000000-0000-4000-8000-000000000002',provider:'stripe',country:'DE'};
const row={invoice_id:input.invoiceId,idempotency_key:'00000000-0000-4000-8000-000000000003',provider:'stripe',method:'card'};
test('ten concurrent requests with simulated atomic database',async()=>{
 let reserved=false;
 const db={async query(sql,args){
  assert.match(sql,/ON CONFLICT\(invoice_id\) DO NOTHING/);
  assert.deepEqual(args,[input.invoiceId,input.userId,'stripe','card']);
  if(reserved)return {rowCount:0,rows:[]};
  reserved=true;
  await new Promise(r=>setImmediate(r));
  return {rowCount:1,rows:[row]};
 }};
 const results=await Promise.all(Array.from({length:10},()=>reserveCheckout(db,input)));
 assert.equal(results.filter(r=>r.action==='reserved_sandbox').length,1);
 assert.equal(results.filter(r=>r.action==='reconcile_or_denied').length,9);
});
test('uncertain database result fails closed',async()=>{
 const db={async query(){throw new Error('connection lost');}};
 assert.deepEqual(await reserveCheckout(db,input),{action:'reconcile_or_denied'});
});
test('invalid identity and route never access database',async()=>{
 let calls=0;const db={async query(){calls++;}};
 assert.equal((await reserveCheckout(db,{...input,userId:'bad'})).action,'denied');
 assert.equal((await reserveCheckout(db,{...input,country:'MD'})).action,'reconcile_or_denied');
 assert.equal(calls,0);
});
