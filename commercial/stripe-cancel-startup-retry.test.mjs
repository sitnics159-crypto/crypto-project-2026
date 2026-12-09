import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {startStripeCancelRuntime} from '../server/stripe-cancel-startup.mjs';
const env={STRIPE_CANCEL_MODE:'sandbox',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_CANCEL_DATABASE_URL:'postgresql://stripe_cancel_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
test('temporary cancellation startup failure retries without restart',async t=>{
 const server=new EventEmitter();t.after(()=>server.emit('close'));
 let attempts=0,closed=0;const events=[];
 let ready;const done=new Promise(resolve=>{ready=resolve;});
 await startStripeCancelRuntime(server,{env,startupRetryMs:1000,log:e=>{events.push(e.event);if(e.event==='stripe_cancel_ready')ready();},poolFactory:()=>{const n=++attempts;return {on(){},async end(){closed++;},async query(sql){if(n===1)throw Error('temporary failure');if(sql.includes('current_user'))return {rows:[{identity:true,member:true,claim_ok:true,finish_ok:true,refund_access:false,elevated:false,direct_access:false}]};return {rows:[]};}};}});
 let timeout;try{await Promise.race([done,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('retry not ready')),5000);})]);}finally{clearTimeout(timeout);}
 assert.equal(attempts,2);assert.equal(closed,1);assert.ok(events.includes('stripe_cancel_startup_retry'));
});
test('unsafe cancellation role stays disabled',async t=>{
 const server=new EventEmitter();t.after(()=>server.emit('close'));const events=[];
 await startStripeCancelRuntime(server,{env,log:e=>events.push(e.event),poolFactory:()=>({on(){},async end(){},async query(){return {rows:[{identity:false}]};}})});
 assert.deepEqual(events,['stripe_cancel_unavailable']);
});
