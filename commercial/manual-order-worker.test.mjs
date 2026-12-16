import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { manualOrderConfig, installProductionManualOrders, manualOrderPermissionCheck, probeProductionManualOrders } from '../server/manual-order-startup.mjs';

const host='ep-ancient-fog-bg5vp81z.c-9.eu-central-1.aws.neon.tech';
const issuer='https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const account=new URL('postgres://reader:fixture@'+host+'/neondb');
const env={COMMERCIAL_MANUAL_ORDERS_ENABLED:'true',COMMERCIAL_PRODUCTION_IDENTITY_ENABLED:'true',COMMERCIAL_GOOGLE_AUTH_ENABLED:'true',COMMERCIAL_MANUAL_ORDER_DATABASE_URL:'postgres://production_manual_order_worker:fixture@'+host+'/neondb?sslmode=disable'};
const privileges={role:'production_manual_order_worker',order_ok:true,elevated:false,memberships:false,schema_create:false,table_access:false,other_execute:false};

test('manual-order worker requires separate production URL, issuer and explicit flags',()=>{
  assert.equal(manualOrderConfig({},issuer,account),null);
  assert.equal(manualOrderConfig({...env,COMMERCIAL_GOOGLE_SESSION_ONLY_ENABLED:'true'},issuer,account),null);
  assert.equal(manualOrderConfig({...env,COMMERCIAL_GOOGLE_AUTH_ENABLED:'false'},issuer,account),null);
  assert.equal(manualOrderConfig({...env,COMMERCIAL_PRODUCTION_IDENTITY_ENABLED:'false'},issuer,account),null);
  const c=manualOrderConfig(env,issuer,account);
  assert.equal(new URL(c.connectionString).search,'');
  assert.throws(()=>manualOrderConfig({...env,COMMERCIAL_MANUAL_ORDER_DATABASE_URL:account.href},issuer,account));
  assert.throws(()=>manualOrderConfig(env,'https://example.invalid',account));
  assert.throws(()=>manualOrderConfig({...env,COMMERCIAL_MANUAL_ORDER_DATABASE_URL:'postgres://production_manual_order_worker:fixture@example.invalid/neondb'},issuer,account));
});
function fixture(roleState) {
  let closed=0; const calls=[]; const options=[]; const server=new EventEmitter();
  const openPool=opts=>{options.push(opts);return {
    on(){}, async end(){closed++},
    async query(sql,args){calls.push({sql,args});return sql===manualOrderPermissionCheck?{rows:[roleState]}:{rows:[{id:'12345678-1234-1234-1234-123456789abc',plan_id:'pro',amount_cents:2900}]}}
  }};
  return {server,openPool,calls,options,closed:()=>closed};
}
test('disabled commercial flow never opens a database connection',async()=>{
  const f=fixture(privileges);
  assert.equal(await installProductionManualOrders({},f.server,issuer,account,f),undefined);
  assert.equal(f.options.length,0);
});
test('only verified dedicated worker can create an order and TLS stays verified',async()=>{
  const f=fixture(privileges);
  const request=await installProductionManualOrders(env,f.server,issuer,account,f);
  assert.equal(f.options[0].ssl.rejectUnauthorized,true);
  assert.equal(new URL(f.options[0].connectionString).username,'production_manual_order_worker');
  assert.equal((await request('test-subject','pro')).status,'awaiting_payment_instructions');
  assert.deepEqual(f.calls[1].args,[issuer,'test-subject','pro']);
  f.server.emit('close');
  assert.equal(f.closed(),1);
});
test('every missing or excessive privilege prevents endpoint startup and closes pool',async()=>{
  for(const change of [{role:'reader'},{order_ok:false},{elevated:true},{memberships:true},{schema_create:true},{table_access:true},{other_execute:true},{order_ok:undefined}]){
    const f=fixture({...privileges,...change});
    await assert.rejects(installProductionManualOrders(env,f.server,issuer,account,f));
    assert.equal(f.calls.length,1);
    assert.equal(f.closed(),1);
  }
});

test('readiness probe uses only catalog query without opening orders or changing identity mode',async()=>{
  const f=fixture(privileges);
  assert.equal(await probeProductionManualOrders(env,issuer,account,f),false);
  assert.equal(f.options.length,0);
  const probeEnv={...env,COMMERCIAL_MANUAL_ORDERS_ENABLED:'false',COMMERCIAL_MANUAL_ORDER_PROBE_ENABLED:'true',COMMERCIAL_GOOGLE_SESSION_ONLY_ENABLED:'true',COMMERCIAL_GOOGLE_AUTH_ENABLED:'false'};
  assert.equal(await probeProductionManualOrders(probeEnv,issuer,account,f),true);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].sql,manualOrderPermissionCheck);
  assert.equal(f.closed(),1);
  const denied=fixture({...privileges,table_access:true});
  await assert.rejects(probeProductionManualOrders(probeEnv,issuer,account,denied));
  assert.equal(denied.closed(),1);
});
