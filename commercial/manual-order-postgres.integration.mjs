import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createNeonAccount } from '../server/neon-account.mjs';
import { createManualOrderService } from '../server/manual-orders.mjs';
import { createProductionIdentityBinder } from './production-identity.mjs';
import { manualOrderPermissionCheck } from '../server/manual-order-startup.mjs';

// Hardcoded disposable CI PostgreSQL only. Never accept DATABASE_URL or production secrets.
if (process.env.GITHUB_ACTIONS!=='true') throw Error('Requires disposable GitHub Actions database');
const local={host:'127.0.0.1',port:5432,database:'manual_order_e2e'};
const admin=new pg.Client({...local,user:'test',password:'test'});
const workerPassword='ci-only-manual-order-fixture';
const identityPassword='ci-only-identity-fixture';
const issuer='https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const origin='https://crypto-project-2026.onrender.com';
const subject='70d854c6-11ec-4103-bb23-316f4ec05165';
const unverified='70d854c6-11ec-4103-bb23-316f4ec05166';
let worker,identity;
await admin.connect();
try {
  for(const file of ['migrations/001_initial.sql','migrations/021_launch_catalog.sql','migrations/032_neon_identities.sql','migrations/033_subscriptions_launch_catalog.sql']) {
    await admin.query(await readFile(new URL(file,import.meta.url),'utf8'));
  }
  // Fixture for the managed-auth data contract, not a live login/OAuth provider.
  await admin.query('CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean NOT NULL,banned boolean)');
  await admin.query('INSERT INTO neon_auth."user" VALUES($1,true,false),($2,false,false)',[subject,unverified]);
  for(const file of ['migrations/062_production_verified_identity.sql','manual-orders-v1.sql','manual-order-request-v1.sql','manual-order-worker-v1.sql']) {
    await admin.query(await readFile(new URL(file,import.meta.url),'utf8'));
  }
  await admin.query("ALTER ROLE production_manual_order_worker LOGIN PASSWORD 'ci-only-manual-order-fixture'; ALTER ROLE production_identity_worker LOGIN PASSWORD 'ci-only-identity-fixture'");
  worker=new pg.Pool({...local,user:'production_manual_order_worker',password:workerPassword,max:2});
  identity=new pg.Pool({...local,user:'production_identity_worker',password:identityPassword,max:1});
  const {rows:[privileges]}=await worker.query(manualOrderPermissionCheck);
  assert.deepEqual(privileges,{role:'production_manual_order_worker',order_ok:true,elevated:false,memberships:false,schema_create:false,table_access:false,other_execute:false});
  await assert.rejects(worker.query('SELECT * FROM commercial.manual_orders'),{code:'42501'});
  await assert.rejects(worker.query('SELECT commercial.bind_verified_production_identity($1,$2)',[issuer,subject]),{code:'42501'});
  await assert.rejects(identity.query('SELECT * FROM commercial.request_manual_order($1,$2,$3)',[issuer,subject,'pro']),{code:'42501'});

  const user={id:subject,emailVerified:true,banned:false};
  const session={session:{userId:subject},user};
  const bind=createProductionIdentityBinder({db:identity,authIssuer:issuer,enabled:true});
  const uid=await bind(session);
  assert.match(uid,/^[a-f0-9-]{36}$/);
  const orderService=createManualOrderService(worker,issuer);
  let responseSession=session;
  const handler=createNeonAccount({
    origin,assets:new Map(),googleEnabled:true,bindIdentity:bind,
    proxy:async()=>Response.json(responseSession),
    requestManualOrder:orderService
  });
  const request=(body={plan:'pro'},source=origin)=>new Request(origin+'/api/account/manual-order',{
    method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(body)
  });
  assert.equal((await handler(request({plan:'pro'},'https://example.invalid'))).status,403);
  responseSession=null;
  assert.equal((await handler(request())).status,401);
  responseSession={session:{userId:subject},user:{...user,emailVerified:false}};
  assert.equal((await handler(request())).status,403);
  responseSession={session:{userId:unverified},user:{id:unverified,emailVerified:true}};
  assert.equal((await handler(request())).status,503); // DB rejects unverifiable assertion
  responseSession=session;
  assert.equal((await handler(request({plan:'pro',amountCents:1}))).status,400);
  // Production starts with an active Free subscription; reproduce the old guard.
  await admin.query("INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES($1,'free','active',now()-interval '1 day',now()+interval '30 days')",[uid]);
  assert.equal((await handler(request())).status,503);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_orders')).rows[0].n,0);
  await admin.query(await readFile(new URL('manual-order-free-upgrade-v2.sql',import.meta.url),'utf8'));
  const results=await Promise.all([handler(request()),handler(request())]);
  for(const res of results) assert.equal(res.status,200);
  const [one,two]=await Promise.all(results.map(res=>res.json()));
  assert.deepEqual(one,two);
  assert.equal(one.amountCents,2900);
  assert.equal(one.currency,'USD');
  assert.equal(one.status,'awaiting_payment_instructions');
  const {rows:[persisted]}=await admin.query('SELECT id,user_id,plan_id,amount_cents,currency FROM commercial.manual_orders');
  assert.deepEqual(persisted,{id:one.id,user_id:uid,plan_id:'pro',amount_cents:2900,currency:'USD'});
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_orders')).rows[0].n,1);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_settlements')).rows[0].n,0);
  const {rows:[free]}=await admin.query('SELECT plan_id,status FROM commercial.subscriptions WHERE user_id=$1',[uid]);
  assert.deepEqual(free,{plan_id:'free',status:'active'});
  const {rows:[afterPrivileges]}=await worker.query(manualOrderPermissionCheck);
  assert.deepEqual(afterPrivileges,privileges);
  // Existing active paid subscriptions still cannot open another manual order.
  await admin.query("UPDATE commercial.subscriptions SET plan_id='pro' WHERE user_id=$1",[uid]);
  assert.equal((await handler(request({plan:'business'}))).status,503);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_orders')).rows[0].n,1);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_settlements')).rows[0].n,0);
  console.log('PASS: verified session fixture -> dedicated identity and order logins -> HTTP handler -> real PostgreSQL pending order; concurrent retry idempotent, Free subscription unchanged by order; paid subscription guard; no payment.');
} finally {
  await Promise.all([worker?.end(),identity?.end()]);
  await admin.end();
}
