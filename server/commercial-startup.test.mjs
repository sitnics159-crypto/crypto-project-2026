import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const source = new URL('./sepolia-http.mjs', import.meta.url);
const startup = new URL('./commercial-startup.mjs', import.meta.url);

test('public HTTP factory does not statically import commercial startup or account modules', async () => {
  const code = await readFile(source, 'utf8');
  assert.doesNotMatch(code, /^\s*import\s+[^\n]*from\s+['"]\.\/(commercial[^'"]*|neon-account\.mjs)['"]/m);
  assert.match(code, /import\('\.\/commercial-startup\.mjs'\)/);
  assert.match(code, /import\('\.\/neon-account\.mjs'\)/);
});

test('read-only factory can be imported and serve health without any startup configuration', () => {
  const code = `import {createSepoliaHttpServer} from ${JSON.stringify(source.href)};
    const server = createSepoliaHttpServer();
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0,'127.0.0.1', resolve); });
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/healthz');
      if (response.status !== 200 || (await response.json()).status !== 'ok') throw Error('health');
      const account = await fetch('http://127.0.0.1:' + server.address().port + '/account');
      if (account.status !== 503) throw Error('account unexpectedly enabled');
    } finally { await new Promise(resolve => server.close(resolve)); }`;
  const r = spawnSync(process.execPath, ['--input-type=module','-e',code], {env:{PATH:process.env.PATH || ''}, encoding:'utf8', timeout:15000});
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /nonce_maintenance|commercial_database_probe/);
});

test('commercial startup without configured credentials does not launch workers or probes', () => {
  const code = `import {startCommercialInfrastructure} from ${JSON.stringify(startup.href)};
    import {EventEmitter} from 'node:events';
    const server = new EventEmitter();
    startCommercialInfrastructure(server);
    if (server.listenerCount('close') !== 0) throw Error('maintenance unexpectedly started');`;
  const r = spawnSync(process.execPath, ['--input-type=module','-e',code], {env:{PATH:process.env.PATH || ''}, encoding:'utf8', timeout:15000});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.deepEqual(JSON.parse(r.stdout.trim()), {event:'nonce_maintenance_config',modeEnabled:false,urlPresent:false});
});

test('Stripe recovery runtime requires explicit Sandbox mode and isolated credentials',async()=>{
 const {stripeRecoveryConfig}=await import('./stripe-link-recovery-startup.mjs');
 const env={STRIPE_LINK_RECOVERY_MODE:'sandbox',STRIPE_LINK_RECOVERY_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_LINK_RECOVERY_DATABASE_URL:'postgres://verification:fixture@isolated.example/db',STRIPE_LINK_ACTIVATION_DATABASE_URL:'postgres://activation:fixture@isolated.example/db',DATABASE_URL:'postgres://primary:fixture@primary.example/db'};
 assert.equal(stripeRecoveryConfig({}),null);
 assert.ok(stripeRecoveryConfig(env));
 assert.throws(()=>stripeRecoveryConfig({...env,STRIPE_LINK_RECOVERY_TEST_SECRET_KEY:'sk_live_fixture'}));
 assert.throws(()=>stripeRecoveryConfig({...env,STRIPE_LINK_ACTIVATION_DATABASE_URL:env.STRIPE_LINK_RECOVERY_DATABASE_URL}));
 assert.throws(()=>stripeRecoveryConfig({...env,DATABASE_URL:'postgres://primary:fixture@isolated-pooler.example/db'}));
 assert.throws(()=>stripeRecoveryConfig({...env,STRIPE_LINK_ACTIVATION_DATABASE_URL:'postgres://activation:fixture@other.example/db'}));
});
test('Stripe worker role verification fails closed on excessive permissions',async()=>{
 const {verifyStripeWorkerRole}=await import('./stripe-link-recovery-startup.mjs');
 const valid={member:true,other:false,allowed:true,denied:false,elevated:false,direct_access:false};
 for(const kind of ['recovery','activation']){
  assert.equal(await verifyStripeWorkerRole({query:async()=>({rows:[valid]})},kind),true);
  for(const patch of [{member:false},{other:true},{allowed:false},{denied:true},{elevated:true},{direct_access:true}])
   assert.equal(await verifyStripeWorkerRole({query:async()=>({rows:[{...valid,...patch}]})},kind),false);
 }
});
test('Stripe startup remains disabled or closes pools on failed role probe',async()=>{
 const {startStripeLinkRecoveryRuntime}=await import('./stripe-link-recovery-startup.mjs');
 const {EventEmitter}=await import('node:events');
 const server=new EventEmitter(),events=[];let opened=0,closed=0;
 const poolFactory=()=>{opened++;return {query:async()=>({rows:[{member:false}]}),end:async()=>{closed++;}}};
 await startStripeLinkRecoveryRuntime(server,{env:{},poolFactory,log:e=>events.push(e)});
 assert.equal(opened,0);
 await startStripeLinkRecoveryRuntime(server,{env:{STRIPE_LINK_RECOVERY_MODE:'sandbox',STRIPE_LINK_RECOVERY_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_LINK_RECOVERY_DATABASE_URL:'postgres://verification:fixture@isolated.example/db',STRIPE_LINK_ACTIVATION_DATABASE_URL:'postgres://activation:fixture@isolated.example/db'},poolFactory,log:e=>events.push(e)});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(opened,2);assert.equal(closed,2);
 assert.equal(server.listenerCount('close'),0);
 assert.deepEqual(events,[{event:'stripe_link_recovery_unavailable'}]);
});

test('recovery can reuse existing test key but never bypasses explicit mode or dedicated invalid key',async()=>{
 const {stripeRecoveryConfig}=await import('./stripe-link-recovery-startup.mjs');
 const env={STRIPE_LINK_RECOVERY_MODE:'sandbox',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_LINK_RECOVERY_DATABASE_URL:'postgres://verification:fixture@isolated.example/db',STRIPE_LINK_ACTIVATION_DATABASE_URL:'postgres://activation:fixture@isolated.example/db'};
 assert.equal(stripeRecoveryConfig(env).secretKey,'sk_test_fixture');
 assert.equal(stripeRecoveryConfig({...env,STRIPE_LINK_RECOVERY_MODE:'off'}),null);
 assert.throws(()=>stripeRecoveryConfig({...env,STRIPE_TEST_SECRET_KEY:'sk_live_fixture'}));
 assert.throws(()=>stripeRecoveryConfig({...env,STRIPE_LINK_RECOVERY_TEST_SECRET_KEY:'sk_live_fixture'}));
});

test('cancellation runtime rejects live keys, primary database and wrong role',async()=>{
 const {stripeCancelConfig,verifyCancelRole}=await import('./stripe-cancel-startup.mjs');
 const env={STRIPE_CANCEL_MODE:'sandbox',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_CANCEL_DATABASE_URL:'postgres://stripe_cancel_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 assert.equal(stripeCancelConfig({}),null);
 assert.ok(stripeCancelConfig(env));
 assert.throws(()=>stripeCancelConfig({...env,STRIPE_TEST_SECRET_KEY:'sk_live_fixture'}));
 assert.throws(()=>stripeCancelConfig({...env,DATABASE_URL:env.STRIPE_CANCEL_DATABASE_URL}));
 assert.throws(()=>stripeCancelConfig({...env,STRIPE_CANCEL_DATABASE_URL:env.STRIPE_CANCEL_DATABASE_URL.replace('stripe_cancel_service','owner')}));
 assert.throws(()=>stripeCancelConfig({...env,STRIPE_CANCEL_DATABASE_URL:env.STRIPE_CANCEL_DATABASE_URL.replace('ep-winter-wind-bgurmbsv','ep-other')}));
 const valid={identity:true,member:true,claim_ok:true,finish_ok:true,refund_access:false,elevated:false,direct_access:false};
 assert.equal(await verifyCancelRole({query:async()=>({rows:[valid]})}),true);
 for(const key of Object.keys(valid))assert.equal(await verifyCancelRole({query:async()=>({rows:[{...valid,[key]:!valid[key]}]})}),false);
});
test('cancellation runtime closes database on failed permission probe',async()=>{
 const {startStripeCancelRuntime}=await import('./stripe-cancel-startup.mjs');
 const {EventEmitter}=await import('node:events');
 const server=new EventEmitter(),events=[];let opened=0,closed=0;
 const poolFactory=()=>{opened++;return {query:async()=>({rows:[{identity:false}]}),end:async()=>{closed++;}}};
 await startStripeCancelRuntime(server,{env:{},poolFactory,log:e=>events.push(e)});
 assert.equal(opened,0);
 await startStripeCancelRuntime(server,{env:{STRIPE_CANCEL_MODE:'sandbox',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_CANCEL_DATABASE_URL:'postgres://stripe_cancel_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'},poolFactory,log:e=>events.push(e)});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(opened,1);assert.equal(closed,1);assert.equal(server.listenerCount('close'),0);
 assert.deepEqual(events,[{event:'stripe_cancel_unavailable'}]);
});

test('Paynet fixture runtime refuses primary database and excessive privileges',async()=>{
 const {paynetFixtureConfig,verifyPaynetFixtureRole,probePaynetFixtureRuntime}=await import('./paynet-fixture-startup.mjs');
 const env={PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_DATABASE_URL:'postgres://paynet_fixture_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 assert.equal(paynetFixtureConfig({}),null);
 assert.ok(paynetFixtureConfig(env));
 assert.throws(()=>paynetFixtureConfig({...env,DATABASE_URL:env.PAYNET_FIXTURE_DATABASE_URL}));
 assert.throws(()=>paynetFixtureConfig({...env,PAYNET_FIXTURE_DATABASE_URL:env.PAYNET_FIXTURE_DATABASE_URL.replace('paynet_fixture_service','owner')}));
 const valid={identity:true,member:true,reserve_ok:true,record_ok:true,reconcile_ok:true,elevated:false,direct_access:false,other_definer:false};
 assert.equal(await verifyPaynetFixtureRole({query:async()=>({rows:[valid]})}),true);
 for(const key of Object.keys(valid))assert.equal(await verifyPaynetFixtureRole({query:async()=>({rows:[{...valid,[key]:!valid[key]}]})}),false);
 let queries=0,closed=0;const events=[];
 await probePaynetFixtureRuntime({env,poolFactory:()=>({query:async()=>{queries++;return {rows:[valid]};},end:async()=>{closed++;}}),log:e=>events.push(e)});
 assert.equal(queries,1);assert.equal(closed,1);
 assert.deepEqual(events,[{event:'paynet_fixture_ready',mode:'offline_fixture'}]);
});

test('Paynet periodic reconciliation gates startup and recovers from connection outage without overlapping cycles',async()=>{
 const {startPaynetFixtureReconciliation}=await import('./paynet-fixture-reconciliation-runtime.mjs');
 const {EventEmitter}=await import('node:events');
 const env={PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_RECONCILE_MODE:'offline_fixture'};
 const server=new EventEmitter(),events=[],timers=[];
 let opens=0,closes=0;
 const schedule=(fn,ms)=>{const timer={fn,ms,cancelled:false,unref(){}};timers.push(timer);return timer;};
 const cancel=t=>{t.cancelled=true;};
 const openRuntime=async()=>{opens++;if(opens===1)throw Error('database offline');return {reconcile:async()=>({action:'reported',total_orders:'1',matched_orders:'1',pending_orders:'0',expired_orders:'0',invalid_orders:'0',matched_cents:'2900'}),close:async()=>{closes++;}};};
 const opts={openRuntime,schedule,cancel,log:e=>events.push(e)};
 await startPaynetFixtureReconciliation(server,{...opts,env:{}});
 await startPaynetFixtureReconciliation(server,{...opts,env:{...env,PAYNET_FIXTURE_RECONCILE_MODE:'live'}});
 assert.equal(timers.length,0);
 const runtime=await startPaynetFixtureReconciliation(server,{...opts,env});
 assert.equal(timers[0].ms,0);
 await timers[0].fn();
 assert.equal(events.at(-1).event,'paynet_fixture_reconcile_unavailable');
 assert.equal(timers[1].ms,900000);
 await timers[1].fn();
 assert.equal(opens,2);assert.equal(closes,1);
 assert.equal(events.at(-1).event,'paynet_fixture_reconcile_batch');
 assert.equal(events.at(-1).matched_cents,'2900');
 assert.equal(timers.length,3);
 await runtime.stop();
 assert.equal(timers[2].cancelled,true);
 await timers[2].fn();
 assert.equal(opens,2);assert.equal(server.listenerCount('close'),0);
});
test('Paynet reconciliation closes in-flight database after server shutdown without publishing stale data',async()=>{
 const {startPaynetFixtureReconciliation}=await import('./paynet-fixture-reconciliation-runtime.mjs');
 const {EventEmitter}=await import('node:events');
 const server=new EventEmitter(),events=[],timers=[];
 let finish,closed=0;
 const pending=new Promise(resolve=>{finish=resolve;});
 const runtime=await startPaynetFixtureReconciliation(server,{
 env:{PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_RECONCILE_MODE:'offline_fixture'},
 schedule:(fn,ms)=>{timers.push(fn);return {unref(){}};},cancel:()=>{},log:e=>events.push(e),
 openRuntime:async()=>({reconcile:()=>pending,close:async()=>{closed++;}})
 });
 const active=timers[0]();await Promise.resolve();
 server.emit('close');
 finish({action:'reported',total_orders:'0',matched_orders:'0',pending_orders:'0',expired_orders:'0',invalid_orders:'0',matched_cents:'0'});
 await active;await runtime.stop();
 assert.equal(closed,1);assert.equal(timers.length,1);
 assert.equal(events.some(e=>e.event==='paynet_fixture_reconcile_batch'),false);
});

test('Paynet review runtime rejects unsafe roles and primary database',async()=>{
 const {paynetReviewConfig,verifyPaynetReviewRole,collectPaynetReview}=await import('./paynet-fixture-review-runtime.mjs');
 const env={PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_REVIEW_MODE:'offline_fixture',PAYNET_FIXTURE_REVIEW_DATABASE_URL:'postgres://paynet_fixture_review_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 assert.equal(paynetReviewConfig({}),null);
 assert.ok(paynetReviewConfig(env));
 assert.throws(()=>paynetReviewConfig({...env,DATABASE_URL:env.PAYNET_FIXTURE_REVIEW_DATABASE_URL}));
 assert.throws(()=>paynetReviewConfig({...env,PAYNET_FIXTURE_REVIEW_DATABASE_URL:env.PAYNET_FIXTURE_REVIEW_DATABASE_URL.replace('paynet_fixture_review_service','owner')}));
 const valid={identity:true,member:true,collect_ok:true,elevated:false,direct_access:false,other_definer:false};
 assert.equal(await verifyPaynetReviewRole({query:async()=>({rows:[valid]})}),true);
 for(const key of Object.keys(valid))assert.equal(await verifyPaynetReviewRole({query:async()=>({rows:[{...valid,[key]:!valid[key]}]})}),false);
 assert.deepEqual(await collectPaynetReview({query:async(sql,args)=>{assert.equal(sql,'SELECT * FROM commercial.collect_paynet_fixture_review($1)');assert.deepEqual(args,[100]);return {rows:[{new_cases:'1',total_cases:'3'}]};}}),{action:'collected',new_cases:'1',total_cases:'3'});
 assert.equal((await collectPaynetReview({query:async()=>({rows:[{new_cases:'101',total_cases:'200'}]})})).action,'reconcile');
});
test('Paynet review resumes after outage and stops scheduling on shutdown',async()=>{
 const {startPaynetReviewRuntime}=await import('./paynet-fixture-review-runtime.mjs');
 const {EventEmitter}=await import('node:events');
 const env={PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_REVIEW_MODE:'offline_fixture',PAYNET_FIXTURE_REVIEW_DATABASE_URL:'postgres://paynet_fixture_review_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 const server=new EventEmitter(),timers=[],events=[];
 let opened=0,closed=0;
 const poolFactory=()=>{opened++;return {query:async(sql)=>{if(opened===1)throw Error('offline');return {rows:[sql.includes('current_user')?{identity:true,member:true,collect_ok:true,elevated:false,direct_access:false,other_definer:false}:{new_cases:'0',total_cases:'1'}]};},end:async()=>{closed++;}};};
 const runtime=await startPaynetReviewRuntime(server,{env,poolFactory,schedule:(fn,ms)=>{const t={fn,ms,unref(){}};timers.push(t);return t;},cancel:t=>{t.cancelled=true;},log:e=>events.push(e)});
 await timers[0].fn();assert.equal(events.at(-1).event,'paynet_fixture_review_unavailable');
 assert.equal(timers[1].ms,900000);
 await timers[1].fn();assert.equal(events.at(-1).action,'collected');
 assert.equal(opened,2);assert.equal(closed,2);
 await runtime.stop();assert.equal(timers[2].cancelled,true);
 await timers[2].fn();assert.equal(opened,2);
});

test('Paynet recheck rejects unsafe roles and inconsistent counts',async()=>{
 const {paynetRecheckConfig,verifyPaynetRecheckRole,recheckPaynetFixtures}=await import('./paynet-fixture-recheck-runtime.mjs');
 const env={PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_RECHECK_MODE:'offline_fixture',PAYNET_FIXTURE_RECHECK_DATABASE_URL:'postgres://paynet_fixture_recheck_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 assert.equal(paynetRecheckConfig({}),null);
 assert.equal(paynetRecheckConfig({...env,PAYNET_FIXTURE_RECHECK_MODE:'live'}),null);
 assert.ok(paynetRecheckConfig(env));
 assert.throws(()=>paynetRecheckConfig({...env,DATABASE_URL:env.PAYNET_FIXTURE_RECHECK_DATABASE_URL}));
 assert.throws(()=>paynetRecheckConfig({...env,PAYNET_FIXTURE_RECHECK_DATABASE_URL:env.PAYNET_FIXTURE_RECHECK_DATABASE_URL.replace('paynet_fixture_recheck_service','owner')}));
 const valid={identity:true,member:true,recheck_ok:true,elevated:false,direct_access:false,other_definer:false};
 assert.equal(await verifyPaynetRecheckRole({query:async()=>({rows:[valid]})}),true);
 for(const key of Object.keys(valid))assert.equal(await verifyPaynetRecheckRole({query:async()=>({rows:[{...valid,[key]:!valid[key]}]})}),false);
 assert.deepEqual(await recheckPaynetFixtures({query:async(sql,args)=>{assert.equal(sql,'SELECT * FROM commercial.recheck_paynet_fixture_review($1)');assert.deepEqual(args,[100]);return {rows:[{checked_cases:'3',matched_cases:'1',open_cases:'2'}]};}}),{action:'checked',checked_cases:'3',matched_cases:'1',open_cases:'2'});
 assert.equal((await recheckPaynetFixtures({query:async()=>({rows:[{checked_cases:'3',matched_cases:'1',open_cases:'1'}]})})).action,'reconcile');
});
test('Paynet recheck recovers from outage and stops scheduling at shutdown',async()=>{
 const {startPaynetRecheckRuntime}=await import('./paynet-fixture-recheck-runtime.mjs');
 const {EventEmitter}=await import('node:events');
 const env={PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_RECHECK_MODE:'offline_fixture',PAYNET_FIXTURE_RECHECK_DATABASE_URL:'postgres://paynet_fixture_recheck_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 const server=new EventEmitter(),timers=[],events=[];
 let opened=0,closed=0;
 const poolFactory=()=>{opened++;return {query:async(sql)=>{if(opened===1)throw Error('offline');return {rows:[sql.includes('current_user')?{identity:true,member:true,recheck_ok:true,elevated:false,direct_access:false,other_definer:false}:{checked_cases:'1',matched_cases:'1',open_cases:'0'}]};},end:async()=>{closed++;}};};
 const runtime=await startPaynetRecheckRuntime(server,{env,poolFactory,schedule:(fn,ms)=>{const t={fn,ms,unref(){}};timers.push(t);return t;},cancel:t=>{t.cancelled=true;},log:e=>events.push(e)});
 await timers[0].fn();assert.equal(events.at(-1).event,'paynet_fixture_recheck_unavailable');
 assert.equal(timers[1].ms,900000);
 await timers[1].fn();assert.equal(events.at(-1).action,'checked');
 assert.equal(opened,2);assert.equal(closed,2);
 await runtime.stop();assert.equal(timers[2].cancelled,true);
 await timers[2].fn();assert.equal(opened,2);
});

test('Unified sandbox payment report validates isolation and aggregate arithmetic',async()=>{
 const {paymentReportConfig,verifyPaymentReportRole,readPaymentReport}=await import('./payment-report-runtime.mjs');
 const env={PAYMENT_REPORT_MODE:'sandbox',PAYMENT_REPORT_DATABASE_URL:'postgres://payment_report_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 assert.equal(paymentReportConfig({}),null);
 assert.equal(paymentReportConfig({...env,PAYMENT_REPORT_MODE:'live'}),null);
 assert.ok(paymentReportConfig(env));
 assert.throws(()=>paymentReportConfig({...env,DATABASE_URL:env.PAYMENT_REPORT_DATABASE_URL}));
 assert.throws(()=>paymentReportConfig({...env,PAYMENT_REPORT_DATABASE_URL:env.PAYMENT_REPORT_DATABASE_URL.replace('payment_report_service','owner')}));
 const role={identity:true,member:true,report_ok:true,elevated:false,direct_access:false,other_definer:false};
 assert.equal(await verifyPaymentReportRole({query:async()=>({rows:[role]})}),true);
 for(const key of Object.keys(role))assert.equal(await verifyPaymentReportRole({query:async()=>({rows:[{...role,[key]:!role[key]}]})}),false);
 const row={stripe_initial_cents:'5800',stripe_renewal_cents:'23200',stripe_refund_cents:'5800',stripe_net_cents:'23200',stripe_ledger_mismatches:'0',stripe_unactivated_receipts:'0',stripe_recovery_pending:'0',stripe_recovery_review:'0',stripe_cancel_pending:'0',stripe_cancel_review:'0',paynet_total:'2',paynet_matched:'2',paynet_pending:'0',paynet_expired:'0',paynet_invalid:'0',paynet_matched_cents:'3900',paynet_review_open:'0',paynet_review_matched:'1',paynet_review_unchecked:'0'};
 const read=r=>readPaymentReport({query:async sql=>{assert.equal(sql,'SELECT * FROM commercial.read_test_payment_report()');return {rows:[r]};}});
 assert.deepEqual(await read({...row,secret:'never logged'}),{action:'reported',stripe_currency:'USD',paynet_currency:'EUR',...row});
 assert.equal((await read({...row,stripe_ledger_mismatches:'1'})).action,'attention');
 assert.equal((await read({...row,paynet_review_open:'1'})).action,'attention');
 assert.equal((await read({...row,stripe_net_cents:'0'})).action,'reconcile');
 assert.equal((await read({...row,paynet_total:'3'})).action,'reconcile');
 assert.equal((await readPaymentReport({query:async()=>{throw Error('offline');}})).action,'unavailable');
});
test('Unified sandbox report retries outage and closes each connection',async()=>{
 const {startPaymentReportRuntime}=await import('./payment-report-runtime.mjs');
 const {EventEmitter}=await import('node:events');
 const env={PAYMENT_REPORT_MODE:'sandbox',PAYMENT_REPORT_DATABASE_URL:'postgres://payment_report_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 const timers=[],events=[],server=new EventEmitter();
 let opened=0,closed=0;
 const runtime=await startPaymentReportRuntime(server,{env,poolFactory:()=>{opened++;return {query:async(sql)=>{if(opened===1)throw Error('offline');return {rows:[sql.includes('current_user')?{identity:true,member:true,report_ok:true,elevated:false,direct_access:false,other_definer:false}:{}]};},end:async()=>{closed++;}};},schedule:(fn,ms)=>{const t={fn,ms,unref(){}};timers.push(t);return t;},cancel:t=>{t.cancelled=true;},log:e=>events.push(e)});
 await timers[0].fn();assert.equal(events.at(-1).event,'payment_report_unavailable');
 assert.equal(timers[1].ms,900000);
 await timers[1].fn();assert.equal(events.at(-1).action,'reconcile');
 assert.equal(opened,2);assert.equal(closed,2);
 await runtime.stop();assert.equal(timers[2].cancelled,true);
 await timers[2].fn();assert.equal(opened,2);
});

test('Payment report alerts deduplicate incident transitions and emit recovery without leaking data',async()=>{
 const {createPaymentReportAlerts}=await import('./payment-report-runtime.mjs');
 const events=[],alert=createPaymentReportAlerts(e=>events.push(e));
 alert({action:'reported'});assert.equal(events.length,0);
 alert({action:'attention',stripe_ledger_mismatches:'1',secret:'private'});
 alert({action:'attention',stripe_ledger_mismatches:'2'});
 assert.deepEqual(events,[{event:'payment_report_alert',mode:'sandbox',severity:'error',codes:['stripe_ledger_mismatches']}]);
 alert({action:'attention',paynet_pending:'1'});
 assert.equal(events.at(-1).severity,'warning');
 alert({action:'unavailable'});alert({action:'unavailable'});
 assert.equal(events.length,3);assert.deepEqual(events.at(-1).codes,['report_unavailable']);
 alert({action:'reconcile'});assert.deepEqual(events.at(-1).codes,['report_invalid']);
 alert({action:'reported'});alert({action:'reported'});
 assert.equal(events.length,5);assert.deepEqual(events.at(-1),{event:'payment_report_recovered',mode:'sandbox'});
 alert({action:'attention',paynet_review_open:'1'});assert.equal(events.length,6);
 assert.equal(JSON.stringify(events).includes('private'),false);
});

test('Persistent sandbox incident writer checks privileges and retries observations across connections',async()=>{
 const {paymentIncidentConfig,verifyPaymentIncidentRole,persistPaymentIncident}=await import('./payment-incident-runtime.mjs');
 const env={PAYMENT_REPORT_MODE:'sandbox',PAYMENT_INCIDENT_MODE:'sandbox',PAYMENT_INCIDENT_DATABASE_URL:'postgres://payment_incident_service:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb'};
 assert.equal(paymentIncidentConfig({}),null);
 assert.equal(paymentIncidentConfig({...env,PAYMENT_INCIDENT_MODE:'live'}),null);
 assert.ok(paymentIncidentConfig(env));
 assert.throws(()=>paymentIncidentConfig({...env,DATABASE_URL:env.PAYMENT_INCIDENT_DATABASE_URL}));
 const role={identity:true,member:true,record_ok:true,read_ok:true,elevated:false,direct_access:false,other_definer:false};
 for(const key of Object.keys(role))assert.equal(await verifyPaymentIncidentRole({query:async()=>({rows:[{...role,[key]:!role[key]}]})}),false);
 let opened=0,closed=0,prior=null,id=0;
 const events=[];
 const poolFactory=()=>{opened++;return {query:async(sql,args)=>{
  if(sql.includes('current_user'))return {rows:[role]};
  assert.equal(sql,'SELECT * FROM commercial.record_payment_report_incident($1::text[])');
  if(opened===1)throw Error('offline');
  const signature=args[0].join(',');
  const action=signature===prior?'unchanged':signature?'alert':'recovered';
  if(action!=='unchanged'){prior=signature;id++;}
  return {rows:[{action,incident_id:String(id)}]};
 },end:async()=>{closed++;}};};
 const persist=codes=>persistPaymentIncident(codes,{env,poolFactory,log:e=>events.push(e)});
 assert.equal(await persist(['report_unavailable']),'unavailable');
 assert.equal(await persist(['report_unavailable']),'alert');
 assert.equal(await persist(['report_unavailable']),'unchanged');
 assert.equal(await persist([]),'recovered');
 assert.equal(opened,4);assert.equal(closed,4);
 assert.equal(events[0].event,'payment_incident_unavailable');
 assert.equal(events.at(-1).action,'recovered');
});

test('Matched Paynet recheck refreshes reporting immediately with no overlapping cycles',async()=>{
 const {startPaymentReportRuntime}=await import('./payment-report-runtime.mjs');
 const {startPaynetRecheckRuntime}=await import('./paynet-fixture-recheck-runtime.mjs');
 const {EventEmitter}=await import('node:events');
 const server=new EventEmitter(),reportTimers=[],recheckTimers=[],events=[],writes=[];
 const schedule=timers=>(fn,ms)=>{const t={fn,ms,cancelled:false,unref(){}};timers.push(t);return t;};
 const cancel=t=>{t.cancelled=true;};
 const host='ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech';
 const env={PAYMENT_REPORT_MODE:'sandbox',PAYMENT_INCIDENT_MODE:'sandbox',PAYMENT_REPORT_DATABASE_URL:'postgres://payment_report_service:fixture@'+host+'/neondb',PAYNET_FIXTURE_MODE:'offline_fixture',PAYNET_FIXTURE_RECHECK_MODE:'offline_fixture',PAYNET_FIXTURE_RECHECK_DATABASE_URL:'postgres://paynet_fixture_recheck_service:fixture@'+host+'/neondb'};
 const role={identity:true,member:true,elevated:false,direct_access:false,other_definer:false};
 const row={stripe_initial_cents:'5800',stripe_renewal_cents:'23200',stripe_refund_cents:'5800',stripe_net_cents:'23200',stripe_ledger_mismatches:'0',stripe_unactivated_receipts:'0',stripe_recovery_pending:'0',stripe_recovery_review:'0',stripe_cancel_pending:'0',stripe_cancel_review:'0',paynet_total:'3',paynet_matched:'3',paynet_pending:'0',paynet_expired:'0',paynet_invalid:'0',paynet_matched_cents:'4400',paynet_review_open:'0',paynet_review_matched:'2',paynet_review_unchecked:'0'};
 let opens=0,closes=0,release,started;
 const pending=new Promise(resolve=>{release=resolve;});
 const entered=new Promise(resolve=>{started=resolve;});
 const report=await startPaymentReportRuntime(server,{env,schedule:schedule(reportTimers),cancel,log:e=>events.push(e),incidentWriter:async codes=>writes.push(codes),poolFactory:()=>{
  const first=++opens===1;
  return {query:async sql=>{
   if(sql.includes('current_user'))return {rows:[{...role,report_ok:true}]};
   if(first){started();await pending;return {rows:[{...row,paynet_review_unchecked:'1'}]};}
   return {rows:[row]};
  },end:async()=>{closes++;}};
 }});
 let rechecks=0;
 const recheck=await startPaynetRecheckRuntime(server,{env,schedule:schedule(recheckTimers),cancel,log:e=>events.push(e),poolFactory:()=>({query:async sql=>({rows:[sql.includes('current_user')?{...role,recheck_ok:true}:++rechecks===1?{checked_cases:'1',matched_cases:'1',open_cases:'0'}:{checked_cases:'0',matched_cases:'0',open_cases:'0'}]}),end:async()=>{}})});
 const active=reportTimers[0].fn();await entered;
 await recheckTimers[0].fn();
 server.emit('payment-report-refresh');server.emit('payment-report-refresh');
 assert.equal(opens,1);assert.equal(reportTimers.length,1);
 release();await active;
 assert.equal(reportTimers[1].ms,0);
 await reportTimers[1].fn();
 assert.deepEqual(writes,[['paynet_review_unchecked'],[]]);
 assert.equal(opens,2);assert.equal(closes,2);
 assert.equal(reportTimers[2].ms,900000);
 await recheckTimers[1].fn();
 assert.equal(reportTimers.length,3);
 server.emit('payment-report-refresh');
 assert.equal(reportTimers[2].cancelled,true);assert.equal(reportTimers[3].ms,0);
 await reportTimers[3].fn();
 assert.equal(opens,3);assert.equal(closes,3);
 assert.equal(events.filter(e=>e.event==='payment_report_recovered').length,1);
 await report.stop();await recheck.stop();
 assert.equal(server.listenerCount('payment-report-refresh'),0);
 assert.equal(reportTimers[4].cancelled,true);
 server.emit('payment-report-refresh');assert.equal(reportTimers.length,5);
});

test('CLI opens HTTP listener before awaiting optional commercial installers', async () => {
 const code=await readFile(source,'utf8');
 const cli=code.slice(code.indexOf('if (process.argv[1] && import.meta.url'));
 const listener=cli.indexOf('server.listen(port, host');
 assert.ok(listener>=0);
 for(const installer of ['installStripeRefundReceiver','installStripeCheckoutReceiver','installNeonAccount']){
  assert.ok(cli.indexOf('await '+installer)>listener,installer);
 }
 assert.match(cli,/checkoutPending \? 503 : 404/);
 assert.match(cli,/refundPending \? 503 : 404/);
});
test('pending account does not prevent public health and never grants protected access',async()=>{
 const {createSepoliaHttpServer}=await import('./sepolia-http.mjs');
 const account={};
 const server=createSepoliaHttpServer({account});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{
  const base='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(base+'/healthz')).status,200);
  assert.equal((await fetch(base+'/account')).status,503);
  assert.equal((await fetch(base+'/api/account/subscription')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('account profile uses text-only rendering and clears on refresh and sign-out',async()=>{
 const client=await readFile(new URL('../account/client.mjs',import.meta.url),'utf8');
 const html=await readFile(new URL('../account/index.html',import.meta.url),'utf8');
 assert.match(html,/<section id="account-profile" hidden/);
 assert.match(client,/function showProfile\(user\) \{[\s\S]*?user\?\.emailVerified !== true/);
 assert.match(client,/profileName\.textContent = name/);
 assert.match(client,/profileEmail\.textContent = user\.email/);
 assert.match(client,/async function refresh\([^\n]*\) \{\n  clearProfile\(\)/);
 assert.match(client,/signout\.addEventListener\('click', \(\) => run\(async \(\) => \{\n  clearProfile\(\)/);
 assert.match(client,/if \(!response\.ok\) throw new Error\(\);\n  const names[\s\S]*?showProfile\(session\.data\.user\)/);
 assert.doesNotMatch(client,/profile(?:Name|Email)\.innerHTML/);
});
