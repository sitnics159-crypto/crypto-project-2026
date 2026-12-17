import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createNeonAccount } from '../server/neon-account.mjs';
import { createManualOrderService } from '../server/manual-orders.mjs';
import { createProductionIdentityBinder } from './production-identity.mjs';
import { manualOrderPermissionCheck } from '../server/manual-order-startup.mjs';
import { buildPilotReport, readPilotTransaction } from './mainnet-pilot-report.mjs';
import { renderPilotPdf } from './pilot-report-pdf.mjs';
import { allocateProfit } from './profit-allocation.mjs';
import { createPilotInquiry } from './pilot-order-intake.mjs';
import { registerReportOrder } from './report-order-registration.mjs';
import { createReportFinanceReader } from '../server/report-finance.mjs';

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
  // Settlement is never callable by the two browser worker roles.
  const settleSql='SELECT commercial.settle_manual_order($1,$2,$3,$4,$5) AS sid';
  await admin.query("UPDATE commercial.subscriptions SET plan_id='free' WHERE user_id=$1",[uid]);
  const {rows:[payment]}=await admin.query("SELECT clock_timestamp() AS paid_at");
  const evidence=[one.id,'bank_transfer','fixture-only-reference-1',2900,payment.paid_at];
  await assert.rejects(admin.query(settleSql,evidence),/Existing active subscription requires review/);
  await admin.query(await readFile(new URL('manual-settlement-free-upgrade-v2.sql',import.meta.url),'utf8'));
  await admin.query("UPDATE commercial.subscriptions SET plan_id='pro' WHERE user_id=$1",[uid]);
  await assert.rejects(admin.query(settleSql,evidence),/Existing active paid subscription requires review/);
  await admin.query("UPDATE commercial.subscriptions SET plan_id='free' WHERE user_id=$1",[uid]);
  await assert.rejects(worker.query(settleSql,evidence),{code:'42501'});
  await assert.rejects(identity.query(settleSql,evidence),{code:'42501'});
  await assert.rejects(admin.query(settleSql,[...evidence.slice(0,3),1,evidence[4]]),/Invalid payment evidence/);
  await assert.rejects(admin.query(settleSql,[...evidence.slice(0,4),new Date('2099-01-01')]),/Invalid payment evidence/);
  await assert.rejects(admin.query(settleSql,[one.id,'crypto','fixture-only-reference-1',2900,payment.paid_at]),/Invalid channel/);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_settlements')).rows[0].n,0);
  assert.equal((await admin.query("SELECT plan_id FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[uid])).rows[0].plan_id,'free');
  const {rows:[settled]}=await admin.query(settleSql,evidence);
  assert.equal((await admin.query(settleSql,evidence)).rows[0].sid,settled.sid);
  await assert.rejects(admin.query(settleSql,[one.id,'bank_transfer','conflicting-reference',2900,payment.paid_at]),/Order already settled/);
  assert.deepEqual((await admin.query("SELECT plan_id,status FROM commercial.subscriptions WHERE user_id=$1 ORDER BY plan_id",[uid])).rows,[{plan_id:'free',status:'cancelled'},{plan_id:'pro',status:'active'}]);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_settlements')).rows[0].n,1);
  assert.deepEqual((await worker.query(manualOrderPermissionCheck)).rows[0],privileges);
  // A second verified customer cannot reuse the same payment reference.
  const second='70d854c6-11ec-4103-bb23-316f4ec05167';
  await admin.query('INSERT INTO neon_auth."user" VALUES($1,true,false)',[second]);
  const secondUid=await bind({session:{userId:second},user:{id:second,emailVerified:true,banned:false}});
  await admin.query("INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES($1,'free','active',now()-interval '1 day',now()+interval '30 days')",[secondUid]);
  const secondOrder=await orderService(second,'pro');
  const {rows:[secondPayment]}=await admin.query('SELECT clock_timestamp() AS paid_at');
  await assert.rejects(admin.query(settleSql,[secondOrder.id,'bank_transfer',evidence[2],2900,secondPayment.paid_at]),{code:'23505'});
  assert.equal((await admin.query("SELECT plan_id FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[secondUid])).rows[0].plan_id,'free');
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.manual_settlements')).rows[0].n,1);
  console.log('PASS: fixture-only settlement upgrades Free atomically after verified evidence input; duplicate reference rolls back; dedicated workers denied.');
  console.log('PASS: verified session fixture -> dedicated identity and order logins -> HTTP handler -> real PostgreSQL pending order; concurrent retry idempotent, Free subscription unchanged by order; paid subscription guard; no payment.');
  // Finance ledger fixture mirrors the production receipt fields and constraints.
  // Only the disposable localhost database above is used, never the real ledger.
  await admin.query(`
    CREATE SCHEMA owner_finance;
    CREATE TABLE owner_finance.receipts(
      receipt_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      channel text NOT NULL, external_id text NOT NULL, currency text NOT NULL,
      amount_atomic numeric NOT NULL CHECK(amount_atomic>0), decimals smallint NOT NULL,
      recipient text NOT NULL CHECK(length(recipient) BETWEEN 4 AND 160),
      received_at timestamptz NOT NULL, verified_at timestamptz NOT NULL DEFAULT now(),
      evidence_ref text NOT NULL CHECK(length(evidence_ref) BETWEEN 8 AND 500),
      purpose text NOT NULL DEFAULT 'unclassified' CHECK(purpose IN ('unclassified','revenue','investment','sponsorship')),
      UNIQUE(channel,external_id),
      CHECK(length(external_id) BETWEEN 8 AND 160 AND external_id=trim(external_id)),
      CHECK(verified_at>=received_at),
      CONSTRAINT receipts_channel_check CHECK(channel IN ('paynet_bank','ethereum','ton')),
      CONSTRAINT receipts_check1 CHECK(
        (channel='paynet_bank' AND currency IN ('MDL','EUR','GBP') AND decimals=2)
        OR (channel='ethereum' AND currency='ETH' AND decimals=18 AND external_id ~ '^0x[0-9a-f]{64}$' AND recipient ~ '^0x[0-9a-f]{40}$')
        OR (channel='ton' AND currency='USDT' AND decimals=6 AND external_id ~ '^[0-9a-f]{64}$' AND recipient ~ '^0:[0-9a-f]{64}$'))
    );
  `);
  const migration=await readFile(new URL('manual-usd-ledger-atomic-v2.sql',import.meta.url),'utf8');
  // Refuse migration if existing settlements have not been reconciled.
  await assert.rejects(admin.query(migration),/Existing manual settlements/);
  await admin.query('ROLLBACK');
  // Reset legacy fabricated settlement in this fixture only.
  await admin.query('DELETE FROM commercial.manual_settlements');
  await admin.query("DELETE FROM commercial.subscriptions WHERE user_id=$1 AND plan_id='pro'",[uid]);
  await admin.query("UPDATE commercial.subscriptions SET status='active' WHERE user_id=$1 AND plan_id='free'",[uid]);
  await admin.query(migration);
  const settleLedger='SELECT commercial.settle_manual_order($1,$2,$3,$4,$5,$6,$7) AS sid';
  const ledgerEvidence=[...evidence,'fixture-merchant','fixture-evidence-doc-1'];
  const counts=async()=> (await admin.query('SELECT (SELECT count(*)::int FROM owner_finance.receipts) AS receipts,(SELECT count(*)::int FROM commercial.manual_settlements) AS settlements')).rows[0];
  assert.deepEqual(await counts(),{receipts:0,settlements:0});
  await assert.rejects(admin.query(settleLedger,ledgerEvidence),/Live payment not approved/);
  await assert.rejects(admin.query(settleSql,evidence),/Legacy settlement disabled/);
  await assert.rejects(worker.query(settleLedger,ledgerEvidence),{code:'42501'});
  await assert.rejects(identity.query(settleLedger,ledgerEvidence),{code:'42501'});
  await assert.rejects(worker.query('UPDATE commercial.manual_orders SET live_payment_approved=true'),{code:'42501'});
  await admin.query('UPDATE commercial.manual_orders SET live_payment_approved=true WHERE id=$1',[one.id]);
  await assert.rejects(admin.query(settleLedger,[...ledgerEvidence.slice(0,6),'']),/Invalid verified payment evidence/);
  await assert.rejects(admin.query(settleLedger,[...ledgerEvidence.slice(0,3),1,...ledgerEvidence.slice(4)]),/Invalid verified payment evidence/);
  assert.deepEqual(await counts(),{receipts:0,settlements:0});
  // Force a late error AFTER receipt and subscription writes. All changes must roll back.
  await admin.query("CREATE FUNCTION commercial.fixture_fail_settlement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture late failure'; END; $$; CREATE TRIGGER fixture_fail BEFORE INSERT ON commercial.manual_settlements FOR EACH ROW EXECUTE FUNCTION commercial.fixture_fail_settlement()");
  await assert.rejects(admin.query(settleLedger,ledgerEvidence),/fixture late failure/);
  assert.deepEqual(await counts(),{receipts:0,settlements:0});
  assert.deepEqual((await admin.query("SELECT plan_id,status FROM commercial.subscriptions WHERE user_id=$1",[uid])).rows,[{plan_id:'free',status:'active'}]);
  await admin.query('DROP TRIGGER fixture_fail ON commercial.manual_settlements; DROP FUNCTION commercial.fixture_fail_settlement()');
  const {rows:[live]}=await admin.query(settleLedger,ledgerEvidence);
  assert.equal((await admin.query(settleLedger,ledgerEvidence)).rows[0].sid,live.sid);
  assert.deepEqual(await counts(),{receipts:1,settlements:1});
  const {rows:[joined]}=await admin.query('SELECT r.currency,r.amount_atomic::text AS amount,r.decimals,r.purpose,s.subscription_id FROM owner_finance.receipts r JOIN commercial.manual_settlements s USING(receipt_id) WHERE s.order_id=$1',[one.id]);
  assert.deepEqual(joined,{currency:'USD',amount:'2900',decimals:2,purpose:'revenue',subscription_id:live.sid});
  await assert.rejects(admin.query(settleLedger,[...ledgerEvidence.slice(0,6),'different-evidence']),/Order already settled/);
  await admin.query('UPDATE commercial.manual_orders SET live_payment_approved=true WHERE id=$1',[secondOrder.id]);
  await assert.rejects(admin.query(settleLedger,[secondOrder.id,'bank_transfer',evidence[2],2900,secondPayment.paid_at,'fixture-merchant','fixture-evidence-doc-2']),{code:'23505'});
  assert.deepEqual(await counts(),{receipts:1,settlements:1});
  assert.equal((await admin.query("SELECT plan_id FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[secondUid])).rows[0].plan_id,'free');
  console.log('PASS: ledger receipt + subscription atomic, test orders blocked, duplicate reference and forced late failure roll back, workers denied.');

  // Continue the same disposable order exercise through operator report generation.
  // This is not a production entitlement or delivery endpoint; no real payment or network I/O.
  const {rows:[active]}=await admin.query(
    "SELECT id,plan_id,status FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[uid]);
  assert.deepEqual(active,{id:live.sid,plan_id:'pro',status:'active'});
  const hash='0x'+'a'.repeat(64), missing='0x'+'b'.repeat(64);
  let fetchCalls=0;
  const readFixture=hashValue=>readPilotTransaction(hashValue,{fetcher:async(url,options)=>{
    fetchCalls++;
    assert.equal(url,'https://crypto-project-2026.onrender.com/api/mainnet/transactions/'+hashValue);
    assert.equal(options.method,'GET');
    if(hashValue===missing)return new Response(null,{status:404});
    return Response.json({
      hash:hashValue, status:'ok', block_number:123, timestamp:'2026-12-17T08:00:00.000Z',
      from:{hash:'0x'+'1'.repeat(40)},to:{hash:'0x'+'2'.repeat(40)},
      value:'1000000000000000001', fee:{type:'actual',value:'21000000000000'}
    });
  }});
  const fullReport=await buildPilotReport([hash],{read:readFixture,pause:async()=>{}});
  assert.equal(fullReport.complete,true);
  const pdf=renderPilotPdf(fullReport,{fixture:true}).toString('ascii');
  for(const expected of ['%PDF-1.4','/Count 1','SYNTHETIC DEMONSTRATION','1.000000000000000001','0.000021',hash,'All hashes observed']) {
    assert.ok(pdf.includes(expected),expected);
  }
  for(const secret of [uid,one.id,live.sid,ledgerEvidence[2],ledgerEvidence[5],ledgerEvidence[6],'/Subtype /Link']) {
    assert.ok(!pdf.includes(secret),'Fixture PDF must not contain order/customer/evidence identifiers or live links');
  }
  const partial=await buildPilotReport([hash,missing],{read:readFixture,pause:async()=>{}});
  assert.equal(partial.complete,false);
  const partialPdf=renderPilotPdf(partial,{fixture:true}).toString('ascii');
  assert.ok(partialPdf.includes('PARTIAL COVERAGE'));
  assert.ok(partialPdf.includes('Not found'));
  assert.equal(fetchCalls,3);
  assert.deepEqual(await counts(),{receipts:1,settlements:1}); // report generation is read-only
  assert.deepEqual((await admin.query("SELECT id,plan_id,status FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[uid])).rows,[active]);
  console.log('PASS: disposable verified customer -> pending order -> atomic fixture settlement -> active Pro -> complete and partial watermarked PDF; no payment, external request, delivery or ledger mutation by report.');


  // One-time report orders are deliberately separate from monthly plans.
  await admin.query(await readFile(new URL('report-orders-ledger-v1.sql',import.meta.url),'utf8'));
  const insertReport="INSERT INTO commercial.report_orders(user_id,hashes,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 day') RETURNING id,amount_cents,currency,live_payment_approved";
  const invalidScopes=[[],[hash,hash],['not-a-hash'],Array.from({length:21},(_,i)=>'0x'+i.toString(16).padStart(64,'0')),[hash,null]];
  for (const invalid of invalidScopes) await assert.rejects(admin.query(insertReport,[uid,invalid]),{code:'23514'});
  await assert.rejects(worker.query(insertReport,[uid,[hash]]),{code:'42501'});
  const reportInquiry=createPilotInquiry([hash]);
  const reportRequest={inquiry:reportInquiry,customerId:uid,
    expiresAt:new Date(Date.now()+86400000).toISOString(),operatorApproved:true};
  await assert.rejects(registerReportOrder(worker,reportRequest),{code:'42501'});
  await assert.rejects(registerReportOrder(identity,reportRequest),{code:'42501'});
  const concurrent=new pg.Client({...local,user:'test',password:'test'});
  await concurrent.connect();
  try {
    const results=await Promise.all([registerReportOrder(admin,reportRequest),registerReportOrder(concurrent,reportRequest)]);
    assert.deepEqual(results.map(r=>r.id),[reportInquiry.inquiryId,reportInquiry.inquiryId]);
    assert.equal(results.filter(r=>r.created).length,1);
  } finally { await concurrent.end(); }
  assert.deepEqual(await registerReportOrder(admin,reportRequest),{id:reportInquiry.inquiryId,created:false});
  await assert.rejects(registerReportOrder(admin,{...reportRequest,customerId:secondUid}),/conflicting/);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM commercial.report_orders')).rows[0].n,1);
  assert.deepEqual(await counts(),{receipts:1,settlements:1});
  const {rows:[reportOrder]}=await admin.query('SELECT id,amount_cents,currency,live_payment_approved FROM commercial.report_orders WHERE id=$1',[reportInquiry.inquiryId]);
  assert.equal(reportOrder.amount_cents,4900);
  assert.equal(reportOrder.currency,'USD');
  assert.equal(reportOrder.live_payment_approved,false);
  const reportSettle='SELECT commercial.settle_report_order($1,$2,$3,$4,$5,$6,$7)::text AS rid';
  const {rows:[reportPayment]}=await admin.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS paid_at");
  const reportEvidence=[reportOrder.id,'bank_transfer','fixture-report-reference-49',4900,reportPayment.paid_at,'fixture-merchant','fixture-report-evidence'];
  await assert.rejects(admin.query(reportSettle,reportEvidence),/Live report payment not approved/);
  await assert.rejects(worker.query(reportSettle,reportEvidence),{code:'42501'});
  await assert.rejects(identity.query(reportSettle,reportEvidence),{code:'42501'});
  await admin.query('UPDATE commercial.report_orders SET live_payment_approved=true WHERE id=$1',[reportOrder.id]);
  await assert.rejects(admin.query(reportSettle,[...reportEvidence.slice(0,3),2900,...reportEvidence.slice(4)]),/Invalid verified report payment evidence/);
  await assert.rejects(admin.query(reportSettle,[...reportEvidence.slice(0,4),new Date('2099-01-01'),...reportEvidence.slice(5)]),/Invalid report payment time/);
  await assert.rejects(admin.query(reportSettle,[reportOrder.id,'bank_transfer',ledgerEvidence[2],4900,reportPayment.paid_at,'fixture-merchant','fixture-report-evidence']),{code:'23505'});
  await admin.query("CREATE FUNCTION commercial.fixture_report_fail() RETURNS trigger LANGUAGE plpgsql AS $fixture$ BEGIN RAISE EXCEPTION 'fixture report late failure'; END; $fixture$; CREATE TRIGGER fixture_report_fail BEFORE UPDATE OF receipt_id ON commercial.report_orders FOR EACH ROW EXECUTE FUNCTION commercial.fixture_report_fail()");
  await assert.rejects(admin.query(reportSettle,reportEvidence),/fixture report late failure/);
  assert.deepEqual(await counts(),{receipts:1,settlements:1});
  assert.equal((await admin.query('SELECT receipt_id FROM commercial.report_orders WHERE id=$1',[reportOrder.id])).rows[0].receipt_id,null);
  await admin.query('DROP TRIGGER fixture_report_fail ON commercial.report_orders; DROP FUNCTION commercial.fixture_report_fail()');
  const {rows:[reportReceipt]}=await admin.query(reportSettle,reportEvidence);
  assert.equal((await admin.query(reportSettle,reportEvidence)).rows[0].rid,reportReceipt.rid);
  await assert.rejects(admin.query(reportSettle,[...reportEvidence.slice(0,6),'conflicting-evidence']),/already settled/);
  const {rows:[reportLedger]}=await admin.query('SELECT r.currency,r.amount_atomic::text AS amount,r.decimals,r.purpose FROM owner_finance.receipts r JOIN commercial.report_orders o ON r.receipt_id=o.receipt_id WHERE o.id=$1',[reportOrder.id]);
  assert.deepEqual(reportLedger,{currency:'USD',amount:'4900',decimals:2,purpose:'revenue'});
  // Hypothetical reconciled costs and taxes, only in disposable CI.
  const netFixture=BigInt(reportLedger.amount)-1000n-500n;
  assert.deepEqual(allocateProfit(netFixture),{owner:1666n,development:1734n});
  assert.deepEqual(allocateProfit(BigInt(reportLedger.amount)-5000n),{owner:0n,development:0n});
  assert.deepEqual(await counts(),{receipts:2,settlements:1});
  assert.deepEqual((await admin.query("SELECT id,plan_id,status FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[uid])).rows,[active]);
  assert.deepEqual((await worker.query(manualOrderPermissionCheck)).rows[0],privileges);
  console.log('PASS: disposable USD 49 report order -> verified fixture receipt, exact retry, duplicate and late rollback; monthly subscriptions unchanged.');

  // Test the exact new aggregate view on disposable CI, not production.
  await admin.query('CREATE ROLE owner_finance_reader NOLOGIN; GRANT USAGE ON SCHEMA owner_finance TO owner_finance_reader');
  await admin.query(await readFile(new URL('report-finance-summary-v1.sql',import.meta.url),'utf8'));
  const readReports=createReportFinanceReader(admin);
  assert.equal((await readReports()).netCents,null);
  const subscriptionReceipt=(await admin.query('SELECT receipt_id FROM commercial.manual_settlements WHERE order_id=$1',[one.id])).rows[0].receipt_id;
  await assert.rejects(admin.query('INSERT INTO owner_finance.report_reconciliations(receipt_id,expense_cents,tax_cents,evidence_ref) VALUES($1,0,0,$2)',[subscriptionReceipt,'fixture-not-report']),{code:'23503'});
  await admin.query('INSERT INTO owner_finance.report_reconciliations(receipt_id,expense_cents,tax_cents,evidence_ref) VALUES($1,1000,500,$2)',[reportReceipt.rid,'fixture-verified-expense-tax']);
  await assert.rejects(admin.query('INSERT INTO owner_finance.report_reconciliations(receipt_id,expense_cents,tax_cents,evidence_ref) VALUES($1,1000,500,$2)',[reportReceipt.rid,'fixture-duplicate']),{code:'23505'});
  const expectedReport={currency:'USD',unpaidCount:'0',settledCount:'1',grossCents:'4900',reconciledCount:'1',expenseCents:'1000',taxCents:'500',netCents:'3400',ownerCents:'1666',projectCents:'1734'};
  await admin.query('SET ROLE owner_finance_reader');
  try {
    assert.deepEqual(await readReports(),expectedReport);
    await assert.rejects(admin.query('SELECT * FROM owner_finance.report_reconciliations'),{code:'42501'});
    await assert.rejects(admin.query('INSERT INTO owner_finance.report_reconciliations(receipt_id,expense_cents,tax_cents,evidence_ref) VALUES($1,0,0,$2)',[reportReceipt.rid,'fixture-denied']),{code:'42501'});
  } finally { await admin.query('RESET ROLE'); }
  await assert.rejects(worker.query('SELECT * FROM owner_finance.report_summary'),{code:'42501'});
  await assert.rejects(identity.query('SELECT * FROM owner_finance.report_summary'),{code:'42501'});
  console.log('PASS: read-only report totals and reconciled 49/51, dedicated reader only, no subscription or duplicate receipts.');


  // Expired-but-still-active paid records: the order API already allows renewal.
  // Reproduce the mismatch before applying the follow-up migration.
  await admin.query("UPDATE commercial.subscriptions SET starts_at=now()-interval '32 days', ends_at=now()-interval '1 day' WHERE id=$1",[live.sid]);
  const renewal=await orderService(subject,'pro');
  assert.equal(renewal.status,'awaiting_payment_instructions');
  assert.notEqual(renewal.id,one.id);
  const {rows:[renewalTime]}=await admin.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS paid_at");
  const renewalEvidence=[renewal.id,'bank_transfer','fixture-renewal-reference-1',2900,renewalTime.paid_at,'fixture-merchant','fixture-renewal-evidence'];
  await admin.query('UPDATE commercial.manual_orders SET live_payment_approved=true WHERE id=$1',[renewal.id]);
  await assert.rejects(admin.query(settleLedger,renewalEvidence),/Existing active paid subscription requires review/);
  assert.deepEqual(await counts(),{receipts:2,settlements:1});
  await admin.query(await readFile(new URL('manual-usd-expired-subscription-v3.sql',import.meta.url),'utf8'));
  await assert.rejects(worker.query(settleLedger,renewalEvidence),{code:'42501'});
  await assert.rejects(identity.query(settleLedger,renewalEvidence),{code:'42501'});
  await assert.rejects(admin.query(settleSql,renewalEvidence.slice(0,5)),/Legacy settlement disabled/);
  // A genuinely unexpired active paid subscription is still protected.
  await admin.query("UPDATE commercial.subscriptions SET ends_at=now()+interval '1 day' WHERE id=$1",[live.sid]);
  await assert.rejects(admin.query(settleLedger,renewalEvidence),/Existing active paid subscription requires review/);
  await admin.query("UPDATE commercial.subscriptions SET ends_at=now()-interval '1 day' WHERE id=$1",[live.sid]);
  await admin.query("CREATE FUNCTION commercial.fixture_renewal_fail() RETURNS trigger LANGUAGE plpgsql AS $fixture$ BEGIN RAISE EXCEPTION 'fixture renewal late failure'; END; $fixture$; CREATE TRIGGER fixture_renewal_fail BEFORE INSERT ON commercial.manual_settlements FOR EACH ROW EXECUTE FUNCTION commercial.fixture_renewal_fail()");
  await assert.rejects(admin.query(settleLedger,renewalEvidence),/fixture renewal late failure/);
  assert.deepEqual(await counts(),{receipts:2,settlements:1});
  assert.equal((await admin.query('SELECT status FROM commercial.subscriptions WHERE id=$1',[live.sid])).rows[0].status,'active');
  await admin.query('DROP TRIGGER fixture_renewal_fail ON commercial.manual_settlements; DROP FUNCTION commercial.fixture_renewal_fail()');
  const {rows:[renewed]}=await admin.query(settleLedger,renewalEvidence);
  assert.notEqual(renewed.sid,live.sid);
  assert.equal((await admin.query(settleLedger,renewalEvidence)).rows[0].sid,renewed.sid);
  assert.deepEqual(await counts(),{receipts:3,settlements:2});
  assert.equal((await admin.query('SELECT status FROM commercial.subscriptions WHERE id=$1',[live.sid])).rows[0].status,'expired');
  assert.deepEqual((await admin.query("SELECT id,plan_id,status FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[uid])).rows,[{id:renewed.sid,plan_id:'pro',status:'active'}]);
  assert.deepEqual(await readReports(),expectedReport);
  assert.deepEqual((await worker.query(manualOrderPermissionCheck)).rows[0],privileges);
  console.log('PASS: expired subscription renewal with atomic receipt, idempotent retry, rollback, active paid guard and worker denial.');

} finally {
  await Promise.all([worker?.end(),identity?.end()]);
  await admin.end();
}
