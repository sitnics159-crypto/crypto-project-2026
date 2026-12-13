import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installSubscriptionSchema} from '../server/commercial-db-subscriptions.mjs';
import pg from 'pg';
import {confirmSandboxPayment} from './sandbox-payment-confirmation.mjs';
import {createHmac} from 'node:crypto';
import {receiveSandboxWebhook} from './sandbox-webhook-inbox.mjs';
import {reserveCheckout} from './checkout-reservation.mjs';
test('parallel checkout reservation on disposable PostgreSQL',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  assert.equal(await installSubscriptionSchema({url:connectionString,localTest:true}),'ready');
  assert.equal(await installSubscriptionSchema({url:connectionString,localTest:true}),'ready');
  const applied=await pool.query("SELECT name FROM commercial_migration.applied WHERE name IN ('028_sandbox_payment_identity.sql','029_sandbox_payment_identity_guard.sql')");
  assert.equal(applied.rowCount,2);
  const userId=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  const other=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  const invoiceId=(await pool.query("INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES($1,'pro',999,'USD',now()+interval '1 day') RETURNING id",[userId])).rows[0].id;
  const input={userId,invoiceId,provider:'stripe',country:'DE'};
  assert.equal((await reserveCheckout(pool,{...input,userId:other})).action,'reconcile_or_denied');
  const clients=await Promise.all(Array.from({length:10},()=>pool.connect()));
  let results;
  try{results=await Promise.all(clients.map((c,i)=>reserveCheckout(c,{...input,provider:i%2?'stripe':'adyen'})));}
  finally{for(const c of clients)c.release();}
  const winners=results.filter(r=>r.action==='reserved_sandbox');
  assert.equal(winners.length,1);
  assert.equal(results.filter(r=>r.action==='reconcile_or_denied').length,9);
  const saved=await pool.query('SELECT idempotency_key,provider FROM commercial.checkout_attempts WHERE invoice_id=$1',[invoiceId]);
  assert.equal(saved.rowCount,1);
  assert.equal(saved.rows[0].idempotency_key,winners[0].idempotency_key);
  assert.equal(saved.rows[0].provider,winners[0].provider);
  assert.equal((await reserveCheckout(pool,input)).action,'reconcile_or_denied');
  const second=(await pool.query("INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES($1,'pro',999,'USD',now()+interval '1 day') RETURNING id",[userId])).rows[0].id;
  const uncertain={...input,invoiceId:second};
  const lostResponse={async query(sql,args){await pool.query(sql,args);throw new Error('simulated lost acknowledgement after commit');}};
  assert.equal((await reserveCheckout(lostResponse,uncertain)).action,'reconcile_or_denied');
  const retries=await Promise.all(Array.from({length:10},()=>reserveCheckout(pool,{...uncertain,provider:'adyen'})));
  assert.ok(retries.every(r=>r.action==='reconcile_or_denied'));
  const persisted=await pool.query('SELECT provider,idempotency_key FROM commercial.checkout_attempts WHERE invoice_id=$1',[second]);
  assert.equal(persisted.rowCount,1);
  assert.equal(persisted.rows[0].provider,'stripe');
  assert.ok(persisted.rows[0].idempotency_key);
  const key=Buffer.alloc(32,7),timestamp='1796238000',now=Number(timestamp);
  const signed=body=>({body,key,timestamp,now,signature:createHmac('sha256',key).update('crypto-sandbox-webhook-v1.').update(timestamp).update('.').update(body).digest('hex')});
  const notification=signed(Buffer.from('{"eventId":"fixture-1","type":"payment"}'));
  const receipts=await Promise.all(Array.from({length:10},()=>receiveSandboxWebhook(pool,notification)));
  assert.equal(receipts.filter(r=>r.action==='recorded').length,1);
  assert.equal(receipts.filter(r=>r.action==='duplicate').length,9);
  assert.equal((await receiveSandboxWebhook(pool,signed(Buffer.from('{"eventId":"fixture-1","type":"changed"}')))).action,'reconcile');
  assert.equal((await receiveSandboxWebhook(pool,{...notification,signature:'00'.repeat(32)})).action,'rejected');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.sandbox_webhook_inbox')).rows[0].n,1);
  // Existing sandbox activation must be idempotent even across independent sessions.
  const payment=(await pool.query("INSERT INTO commercial.test_payments(invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency) VALUES($1,'sandbox','activation-fixture','activation-payment-fixture',999,'USD') RETURNING id",[invoiceId])).rows[0].id;
  const activations=await Promise.all(Array.from({length:10},()=>pool.query('SELECT commercial.activate_test_payment($1) AS sid',[payment])));
  const sid=activations[0].rows[0].sid;
  assert.ok(sid);
  assert.ok(activations.every(r=>r.rows[0].sid===sid));
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_activations WHERE invoice_id=$1',[invoiceId])).rows[0].n,1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[userId])).rows[0].n,1);
  const ledger=(await pool.query('SELECT count(*)::int AS n,sum(amount_cents)::text AS total FROM commercial.test_ledger WHERE payment_id=$1',[payment])).rows[0];
  assert.deepEqual(ledger,{n:1,total:'999'});
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[invoiceId])).rows[0].status,'paid');
  const fresh=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  const inv=(await pool.query("INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES($1,'pro',999,'USD',now()+interval '1 day') RETURNING id",[fresh])).rows[0].id;
  const reservation=await reserveCheckout(pool,{...input,userId:fresh,invoiceId:inv});
  assert.equal(reservation.action,'reserved_sandbox');
  const payload={eventId:'full-chain',paymentId:'full-chain-payment',type:'sandbox.payment.succeeded',invoiceId:inv,reservationKey:reservation.idempotency_key,amountCents:999,currency:'USD'};
  const message=signed(Buffer.from(JSON.stringify(payload)));
  // Keep the original signature while changing each payment identity field.
  for(const patch of [{eventId:'forged-event'},{paymentId:'forged-payment'},{invoiceId:second},{reservationKey:persisted.rows[0].idempotency_key},{amountCents:998},{currency:'EUR'},{type:'sandbox.payment.failed'}]){
   assert.equal((await confirmSandboxPayment(pool,{...message,body:Buffer.from(JSON.stringify({...payload,...patch}))})).action,'rejected');
  }
  assert.equal((await confirmSandboxPayment(pool,{...message,key:Buffer.alloc(32,8)})).action,'rejected');
  assert.equal((await confirmSandboxPayment(pool,{...message,now:now+301})).action,'rejected');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[inv])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_activations WHERE invoice_id=$1',[inv])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[fresh])).rows[0].n,0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM commercial.sandbox_webhook_inbox WHERE event_id IN ('full-chain','forged-event')")).rows[0].n,0);
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[inv])).rows[0].status,'pending');

  assert.equal((await confirmSandboxPayment(pool,{...message,signature:'00'.repeat(32)})).action,'rejected');
  assert.equal((await confirmSandboxPayment(pool,signed(Buffer.from(JSON.stringify({...payload,amountCents:998}))))).action,'reconcile');
  const faultyPool={async connect(){const c=await pool.connect();return {query(sql,args){if(sql.startsWith('UPDATE commercial.checkout_attempts'))throw Error('injected failure after activation');return c.query(sql,args);},release(destroy){c.release(destroy);}};}};
  assert.equal((await confirmSandboxPayment(faultyPool,message)).action,'reconcile');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[inv])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[fresh])).rows[0].n,0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM commercial.sandbox_webhook_inbox WHERE event_id='full-chain'")).rows[0].n,0);
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[inv])).rows[0].status,'pending');

  // Terminate the actual PostgreSQL backend after activation, before commit.
  const disconnectedPool={async connect(){
   const c=await pool.connect();
   // A checked-out pg client emits an error when its backend is terminated.
   // Consume that event only on this deliberately terminated test connection.
   c.on('error',()=>{});
   const pid=(await c.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
   return {async query(sql,args){
    if(sql.startsWith('UPDATE commercial.checkout_attempts')){
     assert.equal((await pool.query('SELECT pg_terminate_backend($1) AS terminated',[pid])).rows[0].terminated,true);
    }
    return c.query(sql,args);
   },release(destroy){c.release(destroy);}};
  }};
  assert.equal((await confirmSandboxPayment(disconnectedPool,message)).action,'reconcile');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[inv])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_activations WHERE invoice_id=$1',[inv])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[fresh])).rows[0].n,0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM commercial.sandbox_webhook_inbox WHERE event_id='full-chain'")).rows[0].n,0);
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[inv])).rows[0].status,'pending');
  assert.equal((await pool.query('SELECT status FROM commercial.checkout_attempts WHERE invoice_id=$1',[inv])).rows[0].status,'created');
  const completed=await Promise.all(Array.from({length:10},()=>confirmSandboxPayment(pool,message)));
  assert.equal(completed.filter(r=>r.action==='activated_sandbox').length,1);
  assert.equal(completed.filter(r=>r.action==='duplicate').length,9);
  assert.equal((await confirmSandboxPayment(pool,signed(Buffer.from(JSON.stringify({...payload,eventId:'different-event'}))))).action,'duplicate');
  for(const [i,patch] of [{reservationKey:persisted.rows[0].idempotency_key},{invoiceId:second,reservationKey:persisted.rows[0].idempotency_key},{amountCents:998}].entries()){
   assert.equal((await confirmSandboxPayment(pool,signed(Buffer.from(JSON.stringify({...payload,...patch,eventId:'replay-mismatch-'+i}))))).action,'reconcile');
  }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM commercial.sandbox_webhook_inbox WHERE event_id LIKE 'replay-mismatch-%'")).rows[0].n,0);
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[second])).rows[0].status,'pending');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[second])).rows[0].n,0);

  assert.equal((await pool.query('SELECT status FROM commercial.checkout_attempts WHERE invoice_id=$1',[inv])).rows[0].status,'paid');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_activations WHERE invoice_id=$1',[inv])).rows[0].n,1);
  assert.deepEqual((await pool.query('SELECT count(*)::int AS n,sum(l.amount_cents)::text AS total FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[inv])).rows[0],{n:1,total:'999'});

  // Commit a new payment, then deliberately lose the successful acknowledgement.
  const ackUser=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  const ackInvoice=(await pool.query("INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at) VALUES($1,'pro',999,'USD',now()+interval '1 day') RETURNING id",[ackUser])).rows[0].id;
  const ackReservation=await reserveCheckout(pool,{...input,userId:ackUser,invoiceId:ackInvoice});
  assert.equal(ackReservation.action,'reserved_sandbox');
  const ackPayload={...payload,eventId:'lost-ack-event',paymentId:'lost-ack-payment',invoiceId:ackInvoice,reservationKey:ackReservation.idempotency_key};
  const ackMessage=signed(Buffer.from(JSON.stringify(ackPayload)));
  let committed=false;
  const lostCommitPool={async connect(){
   const c=await pool.connect();
   return {async query(sql,args){
    const result=await c.query(sql,args);
    if(sql==='COMMIT'){committed=true;throw Error('simulated lost commit acknowledgement');}
    return result;
   },release(destroy){c.release(destroy);}};
  }};
  assert.equal((await confirmSandboxPayment(lostCommitPool,ackMessage)).action,'reconcile');
  assert.equal(committed,true);
  const original=(await pool.query('SELECT subscription_id FROM commercial.test_activations WHERE invoice_id=$1',[ackInvoice])).rows;
  assert.equal(original.length,1);
  assert.equal((await confirmSandboxPayment(pool,ackMessage)).action,'duplicate');
  const ackRetries=await Promise.all(Array.from({length:10},(_,i)=>confirmSandboxPayment(pool,signed(Buffer.from(JSON.stringify({...ackPayload,eventId:'lost-ack-retry-'+i}))))));
  assert.ok(ackRetries.every(r=>r.action==='duplicate'));
  assert.deepEqual((await pool.query('SELECT subscription_id FROM commercial.test_activations WHERE invoice_id=$1',[ackInvoice])).rows,original);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[ackInvoice])).rows[0].n,1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[ackUser])).rows[0].n,1);
  assert.deepEqual((await pool.query('SELECT count(*)::int AS n,sum(l.amount_cents)::text AS total FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[ackInvoice])).rows[0],{n:1,total:'999'});
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[ackInvoice])).rows[0].status,'paid');
  assert.equal((await pool.query('SELECT status FROM commercial.checkout_attempts WHERE invoice_id=$1',[ackInvoice])).rows[0].status,'paid');
  // Reconnect through the installer after committed payment and verify durable identity.
  assert.equal(await installSubscriptionSchema({url:connectionString,localTest:true}),'ready');
  const restarted=new pg.Pool({connectionString,max:2,connectionTimeoutMillis:5000});
  try{
   assert.equal((await confirmSandboxPayment(restarted,signed(Buffer.from(JSON.stringify({...payload,eventId:'restart-replay'}))))).action,'duplicate');
   assert.equal((await restarted.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[inv])).rows[0].n,1);
   assert.equal((await restarted.query('SELECT count(*)::int AS n FROM commercial.test_activations WHERE invoice_id=$1',[inv])).rows[0].n,1);
   assert.deepEqual((await restarted.query('SELECT count(*)::int AS n,sum(l.amount_cents)::text AS total FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[inv])).rows[0],{n:1,total:'999'});
  }finally{await restarted.end();}
 }finally{await pool.end();}
});

test('verified account Professional reservation serializes parallel retries on PostgreSQL', {timeout:30000}, async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try {
  const {readFile}=await import('node:fs/promises');
  const {createAccountTestReservation}=await import('./account-test-reservation.mjs');
  await pool.query(await readFile(new URL('./migrations/032_neon_identities.sql',import.meta.url),'utf8'));
  const issuer='https://sandbox.example/neondb/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  const other=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES ($1,$2,$3),($1,$4,$5)',[issuer,'alice',user,'bob',other]);
  const input={subject:'alice',planId:'pro',amountCents:2900,currency:'usd'};
  assert.throws(()=>createAccountTestReservation({pool,issuer}));
  const reserve=createAccountTestReservation({pool,issuer,enabled:true});
  await assert.rejects(reserve({...input,amountCents:1}));
  await assert.rejects(reserve({...input,subject:'missing'}),/Unbound/);
  const results=await Promise.all(Array.from({length:10},()=>reserve(input)));
  assert.ok(results.every(r=>r.userId===user&&r.invoiceId===results[0].invoiceId&&r.reservationKey===results[0].reservationKey));
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.invoices WHERE user_id=$1',[user])).rows[0].n,1);
  const saved=await pool.query('SELECT i.amount_cents,i.currency,a.idempotency_key FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id WHERE i.id=$1',[results[0].invoiceId]);
  assert.deepEqual(saved.rows,[{amount_cents:2900,currency:'USD',idempotency_key:results[0].reservationKey}]);
  const bob=await reserve({...input,subject:'bob'});
  assert.notEqual(bob.invoiceId,results[0].invoiceId);
  assert.equal(bob.userId,other);
  await pool.query("UPDATE commercial.invoices SET created_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' WHERE id=$1",[results[0].invoiceId]);
  await assert.rejects(reserve(input),/reconciliation/);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.invoices WHERE user_id=$1',[user])).rows[0].n,1);
  await pool.query("INSERT INTO commercial.subscriptions(user_id,plan_id,status,starts_at,ends_at) VALUES($1,'pro','active',now(),now()+interval '1 month')",[other]);
  await assert.rejects(reserve({...input,subject:'bob'}),/Existing subscription/);
 } finally {await pool.end();}
});

test('reserved account checkout reuses Stripe idempotency key and persisted test session', {timeout:30000}, async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try {
  const {readFile}=await import('node:fs/promises');
  const {createAccountTestCheckout}=await import('./account-test-checkout.mjs');
  await pool.query(await readFile(new URL('./migrations/034_stripe_test_checkout_session.sql',import.meta.url),'utf8'));
  const issuer='https://sandbox.example/neondb/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES ($1,$2,$3)',[issuer,'checkout-user',user]);
  const keys=[];
  const opts={pool,issuer,enabled:true,secretKey:'sk_test_fixture',priceId:'price_fixture',origin:'https://example.com',fetcher:async(url,req)=>{
   assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
   assert.equal(req.body.get('line_items[0][price]'),'price_fixture');
   keys.push(req.headers['Idempotency-Key']);
   return {ok:true,json:async()=>({id:'cs_test_accountfixture',url:'https://checkout.stripe.com/c/pay/cs_test_accountfixture',livemode:false})};
  }};
  assert.throws(()=>createAccountTestCheckout({...opts,enabled:false}));
  assert.throws(()=>createAccountTestCheckout({...opts,secretKey:'sk_live_fixture'}));
  const checkout=createAccountTestCheckout(opts);
  const input={subject:'checkout-user',planId:'pro',amountCents:2900,currency:'usd'};
  await assert.rejects(checkout({...input,subject:'unknown'}));
  await assert.rejects(checkout({...input,amountCents:1}));
  assert.equal(keys.length,0);
  const sessions=await Promise.all(Array.from({length:10},()=>checkout(input)));
  assert.ok(sessions.every(s=>s.id==='cs_test_accountfixture'&&s.livemode===false));
  assert.equal(new Set(keys).size,1);
  const saved=await pool.query('SELECT i.amount_cents,a.idempotency_key,a.stripe_test_session_id FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id WHERE i.user_id=$1',[user]);
  assert.equal(saved.rowCount,1);
  assert.equal(saved.rows[0].amount_cents,2900);
  assert.equal(saved.rows[0].stripe_test_session_id,'cs_test_accountfixture');
  assert.equal(keys[0],'checkout-'+saved.rows[0].idempotency_key);
 } finally {await pool.end();}
});

test('restricted account checkout functions preserve one reservation and session', {timeout:30000}, async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try {
  const {readFile}=await import('node:fs/promises');
  const {createAccountCheckoutWorker}=await import('./account-checkout-worker.mjs');
  await pool.query('CREATE ROLE stripe_checkout_worker NOLOGIN');
  await pool.query('GRANT USAGE ON SCHEMA commercial TO stripe_checkout_worker');
  await pool.query(await readFile(new URL('./migrations/041_account_stripe_test_worker.sql',import.meta.url),'utf8'));
  // Run in a disposable CI database; do not alter the legacy catalog for other tests.
  await pool.query("UPDATE commercial.plans SET price_cents=2900 WHERE id='pro'");
  const issuer='https://sandbox.example/neondb/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES ($1,$2,$3)',[issuer,'worker-fixture',user]);
  const db={async query(sql,args){
   const client=await pool.connect();
   try {
    await client.query('SET ROLE stripe_checkout_worker');
    return await client.query(sql,args);
   } finally {
    try {await client.query('RESET ROLE');client.release();}
    catch {client.release(true);}
   }
  }};
  await assert.rejects(db.query('INSERT INTO commercial.users DEFAULT VALUES'),/permission denied/);
  await assert.rejects(db.query("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
  const keys=[];
  const run=createAccountCheckoutWorker({db,issuer,enabled:true,secretKey:'sk_test_fixture',priceId:'price_fixture',origin:'https://example.com',fetcher:async(url,req)=>{
   keys.push(req.headers['Idempotency-Key']);
   return {ok:true,json:async()=>({id:'cs_test_workerfixture',livemode:false,url:'https://checkout.stripe.com/c/pay/cs_test_workerfixture'})};
  }});
  const input={subject:'worker-fixture',planId:'pro',amountCents:2900,currency:'usd'};
  await assert.rejects(run({...input,subject:'unknown'}),/Unbound account/);
  assert.equal(keys.length,0);
  const sessions=await Promise.all(Array.from({length:10},()=>run(input)));
  assert.ok(sessions.every(s=>s.id==='cs_test_workerfixture'));
  assert.equal(new Set(keys).size,1);
  const saved=await pool.query('SELECT i.id,i.amount_cents,a.idempotency_key,a.stripe_test_session_id FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id WHERE i.user_id=$1',[user]);
  assert.equal(saved.rowCount,1);
  const row=saved.rows[0];
  assert.equal(row.amount_cents,2900);
  assert.equal(keys[0],'checkout-'+row.idempotency_key);
  assert.equal(row.stripe_test_session_id,'cs_test_workerfixture');
  for(const id of ['cs_live_fixture','cs_test_otherfixture']){
   await assert.rejects(db.query('SELECT commercial.record_account_stripe_test_session($1,$2,$3,$4)',[user,row.id,row.idempotency_key,id]));
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[user])).rows[0].n,0);
 } finally {await pool.end();}
});


test('ten concurrent verified identity bindings on disposable PostgreSQL',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try {
  const {readFile}=await import('node:fs/promises');
  const {randomUUID}=await import('node:crypto');
  const {createSandboxIdentityBinder}=await import('./sandbox-identity.mjs');
  const issuer='https://ep-winter-wind-bgurmbsv.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
  await pool.query('CREATE SCHEMA neon_auth');
  await pool.query('CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY,"emailVerified" boolean NOT NULL,banned boolean)');
  const subjects=[randomUUID(),randomUUID(),randomUUID(),randomUUID()];
  await pool.query('INSERT INTO neon_auth."user" VALUES ($1,true,false),($2,false,false),($3,true,true),($4,true,false)',subjects);
  await pool.query(await readFile(new URL('./migrations/042_sandbox_verified_identity.sql',import.meta.url),'utf8'));
  const clients=await Promise.all(Array.from({length:10},()=>pool.connect()));
  try {
   await Promise.all(clients.map(c=>c.query('SET ROLE stripe_checkout_worker')));
   const session=id=>({user:{id,emailVerified:true},session:{userId:id}});
   const bind=c=>createSandboxIdentityBinder({db:c,authIssuer:issuer,enabled:true});
   const start=await pool.query('SELECT count(*)::int AS n FROM commercial.users');
   const results=await Promise.all(clients.map(c=>bind(c)(session(subjects[0]))));
   assert.equal(new Set(results).size,1);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.neon_identities WHERE issuer=$1 AND subject=$2',[issuer,subjects[0]])).rows[0].n,1);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.users')).rows[0].n,start.rows[0].n+1);
   assert.equal(await bind(clients[0])(session(subjects[0])),results[0]);
   for(const id of [subjects[1],subjects[2],randomUUID()])await assert.rejects(bind(clients[0])(session(id)),/Unverified sandbox identity/);
   await assert.rejects(clients[0].query('SELECT commercial.bind_verified_sandbox_identity($1,$2)',['https://wrong.example/auth',subjects[0]]),/Invalid sandbox identity/);
   await assert.rejects(clients[0].query('INSERT INTO commercial.users DEFAULT VALUES'),/permission denied/);
   await assert.rejects(clients[0].query('UPDATE commercial.subscriptions SET status=\'active\''),/permission denied/);
   await clients[0].query('BEGIN');
   try {await bind(clients[0])(session(subjects[3]));} finally {await clients[0].query('ROLLBACK');}
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.neon_identities WHERE issuer=$1 AND subject=$2',[issuer,subjects[3]])).rows[0].n,0);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.users')).rows[0].n,start.rows[0].n+1);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[results[0]])).rows[0].n,0);
  } finally {
   for(const c of clients){try{await c.query('RESET ROLE');c.release();}catch{c.release(true);}}
  }
 } finally {await pool.end();}
});


test('timed reservations retain one key and expiry on ten concurrent requests',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/043_timed_stripe_checkout.sql',import.meta.url),'utf8'));
  const issuer='https://timed.example/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,'timed-fixture',user]);
  const clients=await Promise.all(Array.from({length:10},()=>pool.connect()));
  try{
   await Promise.all(clients.map(c=>c.query('SET ROLE stripe_checkout_worker')));
   const reserve=c=>c.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,'timed-fixture']);
   const results=await Promise.all(clients.map(reserve));
   const first=results[0].rows[0];
   assert.ok(first.reservation_key);
   for(const r of results)assert.deepEqual(r.rows[0],first);
   const stored=(await pool.query('SELECT i.id,extract(epoch FROM i.expires_at)::bigint AS order_expiry,a.stripe_test_expires_at FROM commercial.invoices i JOIN commercial.checkout_attempts a ON a.invoice_id=i.id WHERE i.user_id=$1',[user])).rows;
   assert.equal(stored.length,1);
   assert.equal(stored[0].stripe_test_expires_at,first.session_expires_at);
   assert.ok(Math.abs(Number(stored[0].order_expiry)-Number(first.session_expires_at)-900)<=1);
   await pool.query("UPDATE commercial.invoices SET created_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' WHERE id=$1",[first.invoice_id]);
   await assert.rejects(reserve(clients[0]),/reconciliation/);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.invoices WHERE user_id=$1',[user])).rows[0].n,1);
  }finally{for(const c of clients){try{await c.query('RESET ROLE');c.release();}catch{c.release(true);}}}
 }finally{await pool.end();}
});


test('durable payment link binding rejects cross-order and cross-route reuse',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/044_stripe_payment_link_binding.sql',import.meta.url),'utf8'));
  const issuer='https://link.example/auth';
  const users=[];
  for(const subject of ['link-a','link-b']){
   const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
   await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,subject,user]);
   users.push(user);
  }
  const clients=await Promise.all(Array.from({length:10},()=>pool.connect()));
  try{
   await Promise.all(clients.map(c=>c.query('SET ROLE stripe_checkout_worker')));
   const reserve=async subject=>(await clients[0].query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,subject])).rows[0];
   const a=await reserve('link-a'),b=await reserve('link-b');
   const bind=(c,o,id,user=o.user_id)=>c.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4) AS link',[user,o.invoice_id,o.reservation_key,id]);
   const results=await Promise.all(clients.map(c=>bind(c,a,'plink_fixtureA')));
   assert.ok(results.every(r=>r.rows[0].link==='plink_fixtureA'));
   await assert.rejects(bind(clients[0],a,'plink_fixtureB'),/reconciliation/);
   await assert.rejects(bind(clients[0],a,'plink_fixtureA',b.user_id),/reconciliation/);
   await assert.rejects(bind(clients[0],b,'plink_fixtureA'),/duplicate key/);
   await assert.rejects(clients[0].query('SELECT commercial.record_account_stripe_test_session($1,$2,$3,$4)',[a.user_id,a.invoice_id,a.reservation_key,'cs_test_linkfixture']),/reconciliation/);
   await clients[0].query('BEGIN');
   try{await bind(clients[0],b,'plink_fixtureB');}finally{await clients[0].query('ROLLBACK');}
   assert.equal((await pool.query('SELECT stripe_test_payment_link_id FROM commercial.checkout_attempts WHERE invoice_id=$1',[b.invoice_id])).rows[0].stripe_test_payment_link_id,null);
   await assert.rejects(clients[0].query("UPDATE commercial.checkout_attempts SET stripe_test_payment_link_id='plink_forged'"),/permission denied/);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.checkout_attempts WHERE stripe_test_payment_link_id=$1',['plink_fixtureA'])).rows[0].n,1);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=ANY($1::uuid[])',[users])).rows[0].n,0);
  }finally{for(const c of clients){try{await c.query('RESET ROLE');c.release();}catch{c.release(true);}}}
 }finally{await pool.end();}
});


test('restricted Payment Link session binding is idempotent and fails closed',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/045_stripe_payment_link_session.sql',import.meta.url),'utf8'));
  const issuer='https://session-link.example/auth';
  const orders=[];
  for(const subject of ['session-a','session-b']){
   const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
   await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,subject,user]);
   const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,subject])).rows[0];
   o.link='plink_'+subject.replace('-','');
   await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[o.user_id,o.invoice_id,o.reservation_key,o.link]);
   orders.push(o);
  }
  const [a,b]=orders;
  const bind=(db,o,session,link=o.link,user=o.user_id)=>db.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5) AS session',[user,o.invoice_id,o.reservation_key,link,session]);
  const worker=await pool.connect();
  try{
   await worker.query('SET ROLE stripe_checkout_worker');
   await assert.rejects(bind(worker,a,'cs_test_link045'),/permission denied/);
  }finally{try{await worker.query('RESET ROLE');worker.release();}catch{worker.release(true);}}
  const results=await Promise.all(Array.from({length:10},()=>bind(pool,a,'cs_test_link045')));
  assert.ok(results.every(r=>r.rows[0].session==='cs_test_link045'));
  await assert.rejects(bind(pool,a,'cs_test_replacement'),/reconciliation/);
  await assert.rejects(bind(pool,a,'cs_test_link045',b.link),/reconciliation/);
  await assert.rejects(bind(pool,a,'cs_test_link045',a.link,b.user_id),/reconciliation/);
  await assert.rejects(bind(pool,b,'cs_test_link045'),/duplicate key/);
  await assert.rejects(bind(pool,b,'cs_live_invalid'),/Invalid test link session/);
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   try{await bind(client,b,'cs_test_link045B');}finally{await client.query('ROLLBACK');}
  }finally{client.release();}
  assert.equal((await pool.query('SELECT stripe_test_session_id FROM commercial.checkout_attempts WHERE invoice_id=$1',[b.invoice_id])).rows[0].stripe_test_session_id,null);
  await pool.query('UPDATE commercial.checkout_attempts SET stripe_test_expires_at=1 WHERE invoice_id=$1',[b.invoice_id]);
  await assert.rejects(bind(pool,b,'cs_test_link045B'),/reconciliation/);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=ANY($1::uuid[])',[[a.user_id,b.user_id]])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=ANY($1::uuid[])',[[a.invoice_id,b.invoice_id]])).rows[0].n,0);
 }finally{await pool.end();}
});

test('dedicated Stripe API verification role only reads and binds reserved link orders',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:4,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/046_stripe_link_verification_worker.sql',import.meta.url),'utf8'));
  const issuer='https://verify-link.example/auth',subject='verify-worker';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,subject,user]);
  const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,subject])).rows[0];
  await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[o.user_id,o.invoice_id,o.reservation_key,'plink_verify046']);
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_link_verification_worker');
   const r=await c.query('SELECT * FROM commercial.read_stripe_test_link_order($1)',[o.invoice_id]);
   assert.equal(r.rows.length,1);
   assert.equal(r.rows[0].user_id,user);
   assert.equal(r.rows[0].payment_link_id,'plink_verify046');
   assert.ok(Number(r.rows[0].created_at)<Number(r.rows[0].expires_at));
   await assert.rejects(c.query('SELECT * FROM commercial.invoices'),/permission denied/);
   await assert.rejects(c.query('SELECT * FROM commercial.test_payments'),/permission denied/);
   await assert.rejects(c.query('UPDATE commercial.checkout_attempts SET stripe_test_session_id=NULL'),/permission denied/);
   await assert.rejects(c.query('SELECT commercial.activate_test_payment($1)',[o.invoice_id]),/permission denied/);
   const bind=()=>c.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5) AS session',[user,o.invoice_id,o.reservation_key,'plink_verify046','cs_test_verify046']);
   assert.equal((await bind()).rows[0].session,'cs_test_verify046');
   assert.equal((await bind()).rows[0].session,'cs_test_verify046');
   await c.query('RESET ROLE');
   await c.query('SET ROLE stripe_checkout_worker');
   await assert.rejects(c.query('SELECT * FROM commercial.read_stripe_test_link_order($1)',[o.invoice_id]),/permission denied/);
  }finally{try{await c.query('RESET ROLE');c.release();}catch{c.release(true);}}
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[o.invoice_id])).rows[0].n,0);
 }finally{await pool.end();}
});

test('verified Stripe link receipts are unique, restricted and recoverable',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/047_stripe_test_link_receipts.sql',import.meta.url),'utf8'));
  const issuer='https://receipt-link.example/auth';
  const orders=[];
  for(const suffix of ['A','B']){
   const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
   await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,'receipt'+suffix,user]);
   const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,'receipt'+suffix])).rows[0];
   const link='plink_receipt047'+suffix,session='cs_test_receipt047'+suffix;
   await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,link]);
   await pool.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5)',[user,o.invoice_id,o.reservation_key,link,session]);
   const paid=(await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS paid')).rows[0].paid;
   orders.push([o.invoice_id,user,o.reservation_key,link,session,'in_receipt047'+suffix,'inpay_receipt047'+suffix,'pi_receipt047'+suffix,'ch_receipt047'+suffix,'sub_receipt047'+suffix,paid,2900,'usd']);
  }
  const [a,b]=orders;
  const write=(c,args)=>c.query('SELECT commercial.record_verified_stripe_test_link_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS action',args);
  const clients=await Promise.all(Array.from({length:10},()=>pool.connect()));
  try{
   await Promise.all(clients.map(c=>c.query('SET ROLE stripe_link_verification_worker')));
   const invalid=[...a];invalid[11]=2899;
   await assert.rejects(write(clients[0],invalid),/reconciliation/);
   const wrongUser=[...a];wrongUser[1]=b[1];
   await assert.rejects(write(clients[0],wrongUser),/reconciliation/);
   await clients[0].query('BEGIN');
   try{assert.equal((await write(clients[0],a)).rows[0].action,'recorded');}
   finally{await clients[0].query('ROLLBACK');}
   const results=await Promise.all(clients.map(c=>write(c,a)));
   assert.equal(results.filter(r=>r.rows[0].action==='recorded').length,1);
   assert.equal(results.filter(r=>r.rows[0].action==='duplicate').length,9);
   const changed=[...a];changed[8]='ch_changed047';
   await assert.rejects(write(clients[0],changed),/reconciliation/);
   const reused=[...b];reused[7]=a[7];
   await assert.rejects(write(clients[0],reused),/duplicate key/);
   await assert.rejects(clients[0].query('SELECT * FROM commercial.stripe_test_link_receipts'),/permission denied/);
   await assert.rejects(clients[0].query('UPDATE commercial.stripe_test_link_receipts SET amount_cents=1'),/permission denied/);
   assert.equal((await write(clients[0],a)).rows[0].action,'duplicate');
   await clients[0].query('RESET ROLE');
   await clients[0].query('SET ROLE stripe_checkout_worker');
   await assert.rejects(write(clients[0],b),/permission denied/);
  }finally{for(const c of clients){try{await c.query('RESET ROLE');c.release();}catch{c.release(true);}}}
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.stripe_test_link_receipts WHERE invoice_id=ANY($1::uuid[])',[[a[0],b[0]]])).rows[0].n,1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=ANY($1::uuid[])',[[a[0],b[0]]])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=ANY($1::uuid[])',[[a[1],b[1]]])).rows[0].n,0);
 }finally{await pool.end();}
});

test('unified Stripe initial activation shares payment identity and atomic ledger',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:12,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  for(const name of ['035_stripe_test_payment_receipts','036_stripe_test_receipt_activation','037_stripe_test_subscription_binding','038_stripe_test_renewals','048_unified_stripe_test_activation']){
   await pool.query(await readFile(new URL('./migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  const issuer='https://activation-link.example/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,'activation048',user]);
  const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,'activation048'])).rows[0];
  const link='plink_activation048',session='cs_test_activation048';
  await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,link]);
  await pool.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5)',[user,o.invoice_id,o.reservation_key,link,session]);
  const paid=(await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS paid')).rows[0].paid;
  await pool.query('SELECT commercial.record_verified_stripe_test_link_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[o.invoice_id,user,o.reservation_key,link,session,'in_activation048','inpay_activation048','pi_activation048','ch_activation048','sub_activation048',paid,2900,'usd']);
  const activate=(c)=>c.query('SELECT commercial.activate_verified_stripe_test_order($1) AS sid',[o.invoice_id]);
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_link_verification_worker');
   await assert.rejects(activate(c),/permission denied/);
   await c.query('RESET ROLE');
   await c.query('BEGIN');
   try{assert.ok((await activate(c)).rows[0].sid);}
   finally{await c.query('ROLLBACK');}
  }finally{c.release();}
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[o.invoice_id])).rows[0].n,0);
  const results=await Promise.all(Array.from({length:10},()=>activate(pool)));
  const sid=results[0].rows[0].sid;
  assert.ok(results.every(r=>r.rows[0].sid===sid));
  await pool.query('INSERT INTO commercial.stripe_test_payment_receipts(invoice_id,checkout_session_id,stripe_invoice_id,invoice_payment_id,payment_intent_id,event_id,amount_cents,currency,stripe_subscription_id) VALUES($1,$2,$3,$4,$5,$6,2900,$7,$8)',[o.invoice_id,session,'in_activation048','inpay_activation048','pi_activation048','evt_activation048','usd','sub_activation048']);
  assert.equal((await pool.query('SELECT commercial.activate_stripe_test_receipt($1) AS sid',[o.invoice_id])).rows[0].sid,sid);
  assert.deepEqual((await pool.query('SELECT count(*)::int AS n,sum(l.amount_cents)::text AS total FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[o.invoice_id])).rows[0],{n:1,total:'2900'});
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[user])).rows[0].n,1);
  assert.equal((await pool.query('SELECT status FROM commercial.invoices WHERE id=$1',[o.invoice_id])).rows[0].status,'paid');
  assert.equal((await pool.query('SELECT status FROM commercial.checkout_attempts WHERE invoice_id=$1',[o.invoice_id])).rows[0].status,'paid');
 }finally{await pool.end();}
});

test('persisted timely Stripe link payment recovers after reservation expiry',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:4,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/049_stripe_paid_order_recovery.sql',import.meta.url),'utf8'));
  for(const suffix of ['timely','late','cancelled']){
   const issuer='https://recovery049.example/auth';
   const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
   await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,suffix,user]);
   const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,suffix])).rows[0];
   const link='plink_recovery049'+suffix,session='cs_test_recovery049'+suffix;
   await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,link]);
   await pool.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5)',[user,o.invoice_id,o.reservation_key,link,session]);
   const paid=(await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS paid')).rows[0].paid;
   await pool.query('SELECT commercial.record_verified_stripe_test_link_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[o.invoice_id,user,o.reservation_key,link,session,'in_recovery049'+suffix,'inpay_recovery049'+suffix,'pi_recovery049'+suffix,'ch_recovery049'+suffix,'sub_recovery049'+suffix,paid,2900,'usd']);
   // Simulate elapsed time without waiting an hour; retain a valid historical invoice interval.
   await pool.query("UPDATE commercial.invoices SET created_at=to_timestamp($2::bigint-3600),expires_at=to_timestamp($2::bigint+$3::integer) WHERE id=$1",[o.invoice_id,paid,suffix==='late'?-1:1]);
   await pool.query('UPDATE commercial.checkout_attempts SET stripe_test_expires_at=$2::bigint+$3::integer WHERE invoice_id=$1',[o.invoice_id,paid,suffix==='late'?-1:1]);
   if(suffix==='cancelled')await pool.query("UPDATE commercial.invoices SET status='cancelled' WHERE id=$1",[o.invoice_id]);
   await pool.query('SELECT pg_sleep(1.2)');
   const activate=()=>pool.query('SELECT commercial.activate_verified_stripe_test_order($1) AS sid',[o.invoice_id]);
   if(suffix==='timely'){
    const sid=(await activate()).rows[0].sid;
    assert.ok(sid);
    assert.equal((await activate()).rows[0].sid,sid);
   }else await assert.rejects(activate(),/reconciliation/);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[o.invoice_id])).rows[0].n,suffix==='timely'?1:0);
  }
 }finally{await pool.end();}
});

test('expired link recovery binds and records missing evidence atomically',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/050_stripe_expired_link_evidence.sql',import.meta.url),'utf8'));
  const issuer='https://recovery050.example/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,'recovery050',user]);
  const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,'recovery050'])).rows[0];
  const link='plink_recovery050',session='cs_test_recovery050';
  await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,link]);
  const paid=(await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint-10 AS paid')).rows[0].paid;
  await pool.query('UPDATE commercial.invoices SET created_at=to_timestamp($2::bigint-3600),expires_at=to_timestamp($2::bigint+1) WHERE id=$1',[o.invoice_id,paid]);
  await pool.query('UPDATE commercial.checkout_attempts SET stripe_test_expires_at=$2::bigint+1 WHERE invoice_id=$1',[o.invoice_id,paid]);
  const args=[o.invoice_id,user,o.reservation_key,link,session,'in_recovery050','inpay_recovery050','pi_recovery050','ch_recovery050','sub_recovery050',paid,2900,'usd'];
  const sql='SELECT commercial.recover_verified_stripe_test_link_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS action';
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_link_verification_worker');
   assert.equal((await c.query('SELECT * FROM commercial.read_expired_stripe_test_link_order($1)',[o.invoice_id])).rows.length,1);
   const late=args.slice();late[10]=Number(paid)+1;
   await assert.rejects(c.query(sql,late),/reconciliation/);
   const bad=args.slice();bad[8]='bad-charge';
   await assert.rejects(c.query(sql,bad));
   await c.query('RESET ROLE');
   assert.equal((await c.query('SELECT stripe_test_session_id FROM commercial.checkout_attempts WHERE invoice_id=$1',[o.invoice_id])).rows[0].stripe_test_session_id,null);
   await c.query('SET ROLE stripe_link_verification_worker');
   assert.equal((await c.query(sql,args)).rows[0].action,'recorded');
   assert.equal((await c.query(sql,args)).rows[0].action,'duplicate');
   await assert.rejects(c.query('SELECT commercial.activate_verified_stripe_test_order($1)',[o.invoice_id]),/permission denied/);
   await c.query('RESET ROLE');
  }finally{c.release();}
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[o.invoice_id])).rows[0].n,0);
  assert.ok((await pool.query('SELECT commercial.activate_verified_stripe_test_order($1) AS sid',[o.invoice_id])).rows[0].sid);
 }finally{await pool.end();}
});

test('expired link discovery only lists unresolved eligible orders',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:4,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/051_stripe_expired_link_discovery.sql',import.meta.url),'utf8'));
  const issuer='https://discovery051.example/auth',ids=[];
  for(const suffix of ['one','two','active','cancelled']){
   const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
   await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,suffix,user]);
   const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,suffix])).rows[0];
   await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,'plink_discovery051'+suffix]);
   if(suffix!=='active')await pool.query('UPDATE commercial.checkout_attempts SET stripe_test_expires_at=floor(extract(epoch FROM clock_timestamp()))::bigint-1 WHERE invoice_id=$1',[o.invoice_id]);
   if(suffix==='cancelled')await pool.query("UPDATE commercial.invoices SET status='cancelled' WHERE id=$1",[o.invoice_id]);
   if(['one','two'].includes(suffix))ids.push(o.invoice_id);
  }
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_link_verification_worker');
   const sql='SELECT * FROM commercial.list_expired_stripe_test_link_orders($1,$2)';
   const found=[];let after=null;
   for(let i=0;i<100;i++){const r=await c.query(sql,[after,1]);if(!r.rows.length)break;after=r.rows[0].invoice_id;found.push(after);}
   assert.ok(ids.every(id=>found.includes(id)));assert.equal(new Set(found).size,found.length);
   await assert.rejects(c.query(sql,[null,51]),/Invalid recovery batch/);
   await assert.rejects(c.query('SELECT * FROM commercial.invoices'),/permission denied/);
   await c.query('RESET ROLE');
  }finally{c.release();}
 }finally{await pool.end();}
});

test('durable recovery queue leases, retries and fences stale acknowledgements',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,connectionTimeoutMillis:5000,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/052_stripe_recovery_queue.sql',import.meta.url),'utf8'));
  const claim=()=>pool.query('SELECT * FROM commercial.claim_stripe_test_recovery_jobs(1)');
  const claims=(await Promise.all([claim(),claim()])).flatMap(r=>r.rows);
  assert.ok(claims.length>=1);
  assert.equal(new Set(claims.map(r=>r.invoice_id)).size,claims.length);
  const j=claims[0];
  const finish=(token,result)=>pool.query('SELECT commercial.finish_stripe_test_recovery_job($1,$2,$3) AS accepted',[j.invoice_id,token,result]);
  await pool.query("UPDATE commercial.stripe_test_recovery_jobs SET lease_until=clock_timestamp()-interval '1 second',next_attempt_at=clock_timestamp()-interval '1 day' WHERE invoice_id=$1",[j.invoice_id]);
  assert.equal((await finish(j.lease_token,'recorded')).rows[0].accepted,false);
  const retry=(await claim()).rows[0];
  assert.equal(retry.invoice_id,j.invoice_id);
  assert.notEqual(retry.lease_token,j.lease_token);
  assert.equal(retry.attempts,j.attempts+1);
  assert.equal((await finish(j.lease_token,'recorded')).rows[0].accepted,false);
  assert.equal((await finish(retry.lease_token,'unavailable')).rows[0].accepted,true);
  const status=(await pool.query('SELECT state,lease_token,next_attempt_at>clock_timestamp() AS delayed FROM commercial.stripe_test_recovery_jobs WHERE invoice_id=$1',[j.invoice_id])).rows[0];
  assert.deepEqual(status,{state:'pending',lease_token:null,delayed:true});
  await pool.query("UPDATE commercial.stripe_test_recovery_jobs SET attempts=12,next_attempt_at=clock_timestamp() WHERE invoice_id=$1",[j.invoice_id]);
  await claim();
  assert.equal((await pool.query('SELECT state FROM commercial.stripe_test_recovery_jobs WHERE invoice_id=$1',[j.invoice_id])).rows[0].state,'review');
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_link_verification_worker');
   await assert.rejects(c.query('SELECT * FROM commercial.stripe_test_recovery_jobs'),/permission denied/);
   await assert.rejects(c.query('SELECT * FROM commercial.claim_stripe_test_recovery_jobs(11)'),/Invalid recovery batch/);
   await c.query('RESET ROLE');
  }finally{c.release();}
 }finally{await pool.end();}
});

test('restricted recovered activation accepts exact evidence once and denies direct writes',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,connectionTimeoutMillis:5000,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/053_stripe_recovered_link_activation.sql',import.meta.url),'utf8'));
  const issuer='https://activation053.example/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,'activation053',user]);
  const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,'activation053'])).rows[0];
  const link='plink_activation053',session='cs_test_activation053';
  await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,link]);
  await pool.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5)',[user,o.invoice_id,o.reservation_key,link,session]);
  const paid=(await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS paid')).rows[0].paid;
  const args=[o.invoice_id,user,o.reservation_key,link,session,'in_activation053','inpay_activation053','pi_activation053','ch_activation053','sub_activation053',paid,2900,'usd'];
  const record='SELECT commercial.record_verified_stripe_test_link_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)';
  const activate='SELECT commercial.activate_reverified_stripe_test_link($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS sid';
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_link_activation_worker');
   await assert.rejects(c.query(activate,args),/reconciliation/);
   await assert.rejects(c.query(record,args),/permission denied/);
   await assert.rejects(c.query('SELECT commercial.activate_verified_stripe_test_order($1)',[o.invoice_id]),/permission denied/);
   await assert.rejects(c.query('UPDATE commercial.invoices SET status=\'paid\' WHERE id=$1',[o.invoice_id]),/permission denied/);
   await c.query('RESET ROLE');
   await c.query('SET ROLE stripe_link_verification_worker');
   await c.query(record,args);
   await assert.rejects(c.query(activate,args),/permission denied/);
   await c.query('RESET ROLE');
   await c.query('SET ROLE stripe_link_activation_worker');
   assert.equal((await c.query('SELECT * FROM commercial.read_stripe_test_activation_order($1)',[o.invoice_id])).rows.length,1);
   const bad=args.slice();bad[8]='ch_wrong';
   await assert.rejects(c.query(activate,bad),/reconciliation/);
   await c.query('BEGIN');
   try{assert.ok((await c.query(activate,args)).rows[0].sid);}finally{await c.query('ROLLBACK');}
   await c.query('RESET ROLE');
  }finally{c.release();}
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[o.invoice_id])).rows[0].n,0);
  const results=await Promise.all(Array.from({length:6},async()=>{
   const c=await pool.connect();try{await c.query('SET ROLE stripe_link_activation_worker');return (await c.query(activate,args)).rows[0].sid;}finally{await c.query('RESET ROLE');c.release();}
  }));
  assert.ok(results[0]);assert.ok(results.every(s=>s===results[0]));
  assert.deepEqual((await pool.query('SELECT count(*)::int AS n,sum(l.amount_cents)::text AS total FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[o.invoice_id])).rows[0],{n:1,total:'2900'});
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[user])).rows[0].n,1);
 }finally{await pool.end();}
});

test('initial Stripe refund revokes access and preserves one compensating entry',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,connectionTimeoutMillis:5000,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/040_stripe_test_refunds.sql',import.meta.url),'utf8'));
  await pool.query('CREATE ROLE stripe_refund_worker NOLOGIN');
  await pool.query('GRANT USAGE ON SCHEMA commercial TO stripe_refund_worker');
  await pool.query('GRANT EXECUTE ON FUNCTION commercial.apply_stripe_test_refund(text,text,text,integer,text) TO stripe_refund_worker');
  await pool.query(await readFile(new URL('./migrations/054_stripe_initial_refunds.sql',import.meta.url),'utf8'));
  const issuer='https://refund054.example/auth';
  const user=(await pool.query('INSERT INTO commercial.users DEFAULT VALUES RETURNING id')).rows[0].id;
  await pool.query('INSERT INTO commercial.neon_identities VALUES($1,$2,$3)',[issuer,'refund054',user]);
  const o=(await pool.query('SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)',[issuer,'refund054'])).rows[0];
  const link='plink_refund054',session='cs_test_refund054';
  await pool.query('SELECT commercial.record_account_stripe_test_link($1,$2,$3,$4)',[user,o.invoice_id,o.reservation_key,link]);
  await pool.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5)',[user,o.invoice_id,o.reservation_key,link,session]);
  const paid=(await pool.query('SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS paid')).rows[0].paid;
  await pool.query('SELECT commercial.record_verified_stripe_test_link_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[o.invoice_id,user,o.reservation_key,link,session,'in_refund054','inpay_refund054','pi_refund054','ch_refund054','sub_refund054',paid,2900,'usd']);
  const sid=(await pool.query('SELECT commercial.activate_verified_stripe_test_order($1) AS sid',[o.invoice_id])).rows[0].sid;
  const args=['re_refund054','pi_refund054','evt_refund054',2900,'usd'];
  const apply='SELECT commercial.apply_stripe_test_refund($1,$2,$3,$4,$5) AS action';
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_refund_worker');
   await assert.rejects(c.query('SELECT * FROM commercial.stripe_test_initial_refunds'),/permission denied/);
   await assert.rejects(c.query('SELECT commercial.apply_stripe_test_initial_refund($1,$2,$3,$4,$5)',args),/permission denied/);
   const partial=args.slice();partial[3]=100;
   assert.equal((await c.query(apply,partial)).rows[0].action,'reconcile');
   await c.query('BEGIN');
   try{assert.equal((await c.query(apply,args)).rows[0].action,'refunded_test');}finally{await c.query('ROLLBACK');}
   await c.query('RESET ROLE');
  }finally{c.release();}
  assert.equal((await pool.query('SELECT status FROM commercial.subscriptions WHERE id=$1',[sid])).rows[0].status,'active');
  const results=await Promise.all(Array.from({length:6},()=>pool.query(apply,args)));
  assert.equal(results.filter(r=>r.rows[0].action==='refunded_test').length,1);
  assert.equal(results.filter(r=>r.rows[0].action==='duplicate').length,5);
  assert.equal((await pool.query('SELECT status FROM commercial.subscriptions WHERE id=$1',[sid])).rows[0].status,'cancelled');
  assert.deepEqual((await pool.query("SELECT count(*)::int AS n,sum(amount_cents)::text AS total FROM commercial.test_ledger WHERE reference='stripe_refund:re_refund054'")).rows[0],{n:1,total:'2900'});
  assert.equal((await pool.query('SELECT commercial.activate_verified_stripe_test_order($1) AS sid',[o.invoice_id])).rows[0].sid,sid);
  assert.equal((await pool.query('SELECT status FROM commercial.subscriptions WHERE id=$1',[sid])).rows[0].status,'cancelled');
  const conflict=args.slice();conflict[0]='re_other054';assert.equal((await pool.query(apply,conflict)).rows[0].action,'reconcile');
 }finally{await pool.end();}
});

test('refund cancellation queue survives lost lease and rejects duplicate acknowledgement',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/055_stripe_cancel_queue.sql',import.meta.url),'utf8'));
  const claims=await Promise.all(Array.from({length:6},()=>pool.query('SELECT * FROM commercial.claim_stripe_test_cancel_jobs(5)')));
  const jobs=claims.flatMap(r=>r.rows);
  assert.equal(jobs.length,1);
  const job=jobs[0];assert.equal(job.stripe_subscription_id,'sub_refund054');
  const finish='SELECT commercial.finish_stripe_test_cancel_job($1,$2,$3) AS accepted';
  const c=await pool.connect();
  try{
   await c.query('SET ROLE stripe_cancel_worker');
   await assert.rejects(c.query('SELECT * FROM commercial.stripe_test_cancel_jobs'),/permission denied/);
   await assert.rejects(c.query("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
   assert.equal((await c.query(finish,[job.payment_id,job.lease_token,'unavailable'])).rows[0].accepted,true);
   assert.equal((await c.query(finish,[job.payment_id,job.lease_token,'canceled'])).rows[0].accepted,false);
   await c.query('RESET ROLE');
  }finally{c.release();}
  await pool.query("UPDATE commercial.stripe_test_cancel_jobs SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE payment_id=$1",[job.payment_id]);
  const retry=(await pool.query('SELECT * FROM commercial.claim_stripe_test_cancel_jobs(5)')).rows[0];
  assert.notEqual(retry.lease_token,job.lease_token);
  await pool.query("UPDATE commercial.stripe_test_cancel_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE payment_id=$1",[job.payment_id]);
  const recovered=(await pool.query('SELECT * FROM commercial.claim_stripe_test_cancel_jobs(5)')).rows[0];
  assert.equal((await pool.query(finish,[job.payment_id,retry.lease_token,'canceled'])).rows[0].accepted,false);
  assert.equal((await pool.query(finish,[job.payment_id,recovered.lease_token,'canceled'])).rows[0].accepted,true);
  assert.equal((await pool.query('SELECT * FROM commercial.claim_stripe_test_cancel_jobs(5)')).rowCount,0);
  assert.equal((await pool.query('SELECT state FROM commercial.stripe_test_cancel_jobs WHERE payment_id=$1',[job.payment_id])).rows[0].state,'done');
 }finally{await pool.end();}
});

test('Paynet offline EUR evidence persists once and cannot activate real subscriptions',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  const {randomUUID}=await import('node:crypto');
  await pool.query(await readFile(new URL('./migrations/056_paynet_fixture_persistence.sql',import.meta.url),'utf8'));
  const snapshot=async()=> (await pool.query("SELECT (SELECT count(*) FROM commercial.test_ledger) AS ledger,(SELECT count(*) FROM commercial.test_activations) AS activations,(SELECT count(*) FROM commercial.subscriptions) AS subscriptions,(SELECT count(*) FROM commercial.test_payments) AS payments")).rows[0];
  const before=await snapshot();
  const ids=[randomUUID(),randomUUID(),randomUUID()];
  const expiry=new Date(Date.now()+3600000).toISOString();
  const reserve='SELECT commercial.reserve_paynet_fixture($1,$2,$3,$4,$5,$6) AS action';
  const record='SELECT commercial.record_paynet_fixture($1,$2,$3,$4,$5,$6,$7) AS action';
  const order=[...ids,2900,'EUR',expiry];
  const reserved=await Promise.all(Array.from({length:6},()=>pool.query(reserve,order)));
  assert.equal(reserved.filter(r=>r.rows[0].action==='fixture_reserved').length,1);
  assert.equal(reserved.filter(r=>r.rows[0].action==='fixture_duplicate').length,5);
  assert.equal((await pool.query(reserve,[...ids,2901,'EUR',expiry])).rows[0].action,'reconcile');
  assert.equal((await pool.query(reserve,[randomUUID(),ids[1],randomUUID(),2900,'USD',expiry])).rows[0].action,'denied');
  const second=[randomUUID(),ids[1],randomUUID(),2900,'EUR',expiry];
  assert.equal((await pool.query(reserve,second)).rows[0].action,'fixture_reserved');
  const paid=(await pool.query("SELECT clock_timestamp()::text AS paid")).rows[0].paid;
  const evidence=[ids[0],ids[2],'fixture_payment056','fixture_event056',2900,'EUR',paid];
  for(const args of [[...evidence.slice(0,4),2899,'EUR',paid],[...evidence.slice(0,5),'USD',paid],[ids[0],randomUUID(),...evidence.slice(2)],[...evidence.slice(0,6),new Date(Date.now()+7200000).toISOString()]])assert.equal((await pool.query(record,args)).rows[0].action,'unmatched');
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   await c.query('SET LOCAL ROLE paynet_fixture_worker');
   assert.equal((await c.query(record,evidence)).rows[0].action,'fixture_recorded');
   await c.query('ROLLBACK');
   await c.query('SET ROLE paynet_fixture_worker');
   await assert.rejects(c.query('SELECT * FROM commercial.paynet_fixture_receipts'),/permission denied/);
   await assert.rejects(c.query("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
   await c.query('RESET ROLE');
  }finally{c.release();}
  const recorded=await Promise.all(Array.from({length:6},()=>pool.query(record,evidence)));
  assert.equal(recorded.filter(r=>r.rows[0].action==='fixture_recorded').length,1);
  assert.equal(recorded.filter(r=>r.rows[0].action==='fixture_duplicate').length,5);
  assert.equal((await pool.query(record,[second[0],second[2],...evidence.slice(2)])).rows[0].action,'reconcile');
  assert.equal((await pool.query(record,[...evidence.slice(0,3),'fixture_other056',...evidence.slice(4)])).rows[0].action,'reconcile');
  assert.equal((await pool.query('SELECT count(*)::integer AS n FROM commercial.paynet_fixture_receipts')).rows[0].n,1);
  assert.deepEqual(await snapshot(),before);
 }finally{await pool.end();}
});

test('Paynet reconciliation is read-only and classifies fixture states',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:2,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/057_paynet_fixture_reconciliation.sql',import.meta.url),'utf8'));
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   await c.query("INSERT INTO commercial.paynet_fixture_orders(invoice_id,user_id,reservation_key,amount_cents,currency,created_at,expires_at) VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1000,'EUR',now()-interval '2 hours',now()-interval '1 hour')");
   const before=(await c.query("SELECT md5(string_agg(row_to_json(l)::text,',' ORDER BY l.id)) AS digest FROM commercial.test_ledger l")).rows[0];
   await c.query('SET LOCAL ROLE paynet_fixture_worker');
   const {readPaynetFixtureReport}=await import('./paynet-fixture-reconciliation.mjs');
   const report=await readPaynetFixtureReport(c);
   assert.deepEqual(report,{action:'reported',mode:'offline_fixture',currency:'EUR',total_orders:'3',matched_orders:'1',pending_orders:'1',expired_orders:'1',invalid_orders:'0',matched_cents:'2900'});
   await c.query('RESET ROLE');
   assert.deepEqual((await c.query("SELECT md5(string_agg(row_to_json(l)::text,',' ORDER BY l.id)) AS digest FROM commercial.test_ledger l")).rows[0],before);
   await c.query('ROLLBACK');
  }finally{c.release();}
 }finally{await pool.end();}
});

test('Paynet fixture review records expired cases once, with bounded collection and no ledger writes',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/058_paynet_fixture_review.sql',import.meta.url),'utf8'));
  const snapshot=async()=> (await pool.query("SELECT (SELECT count(*) FROM commercial.test_ledger) AS ledger,(SELECT count(*) FROM commercial.test_activations) AS activations,(SELECT count(*) FROM commercial.test_payments) AS payments,(SELECT count(*) FROM commercial.subscriptions) AS subscriptions")).rows[0];
  const before=await snapshot();
  await pool.query("INSERT INTO commercial.paynet_fixture_orders(invoice_id,user_id,reservation_key,amount_cents,currency,created_at,expires_at) SELECT gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1000,'EUR',now()-interval '2 hours',now()-interval '1 hour' FROM generate_series(1,3)");
  const collect='SELECT * FROM commercial.collect_paynet_fixture_review($1)';
  const c=await pool.connect();
  try{
   await c.query('SET ROLE paynet_fixture_review_worker');
   await assert.rejects(c.query(collect,[101]),/invalid review limit/);
   await assert.rejects(c.query('SELECT * FROM commercial.paynet_fixture_review'),/permission denied/);
   await assert.rejects(c.query("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
   await assert.rejects(c.query('SELECT commercial.reserve_paynet_fixture(NULL,NULL,NULL,NULL,NULL,NULL)'),/permission denied/);
   const first=(await c.query(collect,[1])).rows[0];
   assert.equal(first.new_cases,'1');assert.equal(first.total_cases,'1');
   await c.query('RESET ROLE');
  }finally{c.release();}
  const runs=await Promise.all(Array.from({length:6},()=>pool.query(collect,[100])));
  assert.equal(runs.reduce((sum,r)=>sum+Number(r.rows[0].new_cases),0),2);
  assert.deepEqual((await pool.query(collect,[100])).rows[0],{new_cases:'0',total_cases:'3'});
  assert.deepEqual(await snapshot(),before);
 }finally{await pool.end();}
});

test('Paynet review recheck preserves history and recognizes late recorded valid fixture evidence',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/059_paynet_fixture_review_recheck.sql',import.meta.url),'utf8'));
  const snapshot=async()=> (await pool.query("SELECT (SELECT count(*) FROM commercial.test_ledger) AS ledger,(SELECT count(*) FROM commercial.test_activations) AS activations,(SELECT count(*) FROM commercial.test_payments) AS payments,(SELECT count(*) FROM commercial.subscriptions) AS subscriptions")).rows[0];
  const before=await snapshot();
  const recheck='SELECT * FROM commercial.recheck_paynet_fixture_review($1)';
  const c=await pool.connect();
  try{
   await c.query('SET ROLE paynet_fixture_recheck_worker');
   await assert.rejects(c.query(recheck,[101]),/invalid recheck limit/);
   await assert.rejects(c.query('SELECT * FROM commercial.paynet_fixture_review_checks'),/permission denied/);
   await assert.rejects(c.query('SELECT * FROM commercial.collect_paynet_fixture_review(100)'),/permission denied/);
   await assert.rejects(c.query("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
   assert.deepEqual((await c.query(recheck,[1])).rows[0],{checked_cases:'1',matched_cases:'0',open_cases:'1'});
   await c.query('RESET ROLE');
  }finally{c.release();}
  const concurrent=await Promise.all(Array.from({length:6},()=>pool.query(recheck,[100])));
  assert.equal(concurrent.reduce((n,r)=>n+Number(r.rows[0].checked_cases),0),2);
  assert.deepEqual((await pool.query(recheck,[100])).rows[0],{checked_cases:'0',matched_cases:'0',open_cases:'0'});
  const o=(await pool.query("SELECT o.invoice_id,o.reservation_key,o.amount_cents,o.currency,(o.created_at+interval '1 second')::text AS paid FROM commercial.paynet_fixture_orders o JOIN commercial.paynet_fixture_review v USING(invoice_id) WHERE v.reason='expired_unpaid' ORDER BY o.invoice_id LIMIT 1")).rows[0];
  assert.equal((await pool.query('SELECT commercial.record_paynet_fixture($1,$2,$3,$4,$5,$6,$7) AS action',[o.invoice_id,o.reservation_key,'fixture_payment059','fixture_event059',o.amount_cents,o.currency,o.paid])).rows[0].action,'fixture_recorded');
  // Advance fixture history only in disposable CI to simulate elapsed time.
  await pool.query("UPDATE commercial.paynet_fixture_review_checks SET checked_at=checked_at-interval '16 minutes'");
  assert.deepEqual((await pool.query(recheck,[100])).rows[0],{checked_cases:'3',matched_cases:'1',open_cases:'2'});
  assert.equal((await pool.query('SELECT count(*) AS n FROM commercial.paynet_fixture_review_checks')).rows[0].n,'6');
  assert.deepEqual(await snapshot(),before);
 }finally{await pool.end();}
});

test('Unified test payment report isolates currency totals and grants aggregate-only access',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:2,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/060_test_payment_report.sql',import.meta.url),'utf8'));
  const c=await pool.connect();
  try{
   const snapshot=()=>c.query("SELECT md5(string_agg(row_to_json(l)::text,',' ORDER BY l.id)) AS digest FROM commercial.test_ledger l");
   const before=(await snapshot()).rows[0];
   const expected=(await c.query("SELECT coalesce(sum(p.amount_cents::numeric),0) AS cents FROM commercial.test_payments p JOIN commercial.test_activations a ON a.payment_id=p.id WHERE p.provider='stripe_test'")).rows[0].cents;
   const paynet=(await c.query('SELECT * FROM commercial.reconcile_paynet_fixtures()')).rows[0];
   await c.query('SET ROLE payment_report_worker');
   const r=(await c.query('SELECT * FROM commercial.read_test_payment_report()')).rows[0];
   assert.equal(r.stripe_initial_cents,expected);
   assert.equal(BigInt(r.stripe_net_cents),BigInt(r.stripe_initial_cents)+BigInt(r.stripe_renewal_cents)-BigInt(r.stripe_refund_cents));
   assert.equal(r.paynet_total,paynet.total_orders);
   assert.equal(r.paynet_matched_cents,paynet.matched_cents);
   assert.equal(BigInt(r.paynet_total),BigInt(r.paynet_matched)+BigInt(r.paynet_pending)+BigInt(r.paynet_expired)+BigInt(r.paynet_invalid));
   assert.equal(r.paynet_review_open,'2');assert.equal(r.paynet_review_matched,'1');assert.equal(r.paynet_review_unchecked,'0');
   await assert.rejects(c.query('SELECT * FROM commercial.test_ledger'),/permission denied/);
   await assert.rejects(c.query('SELECT * FROM commercial.recheck_paynet_fixture_review(100)'),/permission denied/);
   await assert.rejects(c.query("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
   await c.query('RESET ROLE');
   assert.deepEqual((await snapshot()).rows[0],before);
  }finally{c.release();}
 }finally{await pool.end();}
});

test('Payment incident history persists transitions across connections and rejects invalid codes',{timeout:30000},async()=>{
 const connectionString=process.env.CHECKOUT_TEST_DATABASE;
 assert.equal(connectionString,'postgres://test:test@127.0.0.1:5432/checkout_test');
 const pool=new pg.Pool({connectionString,max:8,statement_timeout:10000});
 try{
  const {readFile}=await import('node:fs/promises');
  await pool.query(await readFile(new URL('./migrations/061_payment_report_incidents.sql',import.meta.url),'utf8'));
  const snapshot=async()=> (await pool.query("SELECT md5(string_agg(row_to_json(l)::text,',' ORDER BY l.id)) AS digest FROM commercial.test_ledger l")).rows[0];
  const before=await snapshot();
  const record='SELECT * FROM commercial.record_payment_report_incident($1::text[])';
  const latest='SELECT * FROM commercial.read_payment_report_incident()';
  const restricted=async(sql,args=[])=>{
   const c=await pool.connect();
   try{await c.query('SET ROLE payment_incident_worker');return (await c.query(sql,args)).rows;}
   finally{await c.query('RESET ROLE');c.release();}
  };
  assert.deepEqual(await restricted(latest),[]);
  assert.deepEqual(await restricted(record,[[]]),[{action:'unchanged',incident_id:null}]);
  await assert.rejects(restricted(record,[['secret']]),/invalid incident codes/);
  await assert.rejects(restricted('SELECT * FROM commercial.payment_report_incidents'),/permission denied/);
  await assert.rejects(restricted('SELECT * FROM commercial.test_ledger'),/permission denied/);
  await assert.rejects(restricted("UPDATE commercial.subscriptions SET status='active'"),/permission denied/);
  await assert.rejects(restricted('SELECT * FROM commercial.read_test_payment_report()'),/permission denied/);
  const codes=['report_unavailable','stripe_ledger_mismatches'];
  const results=await Promise.all(Array.from({length:6},()=>restricted(record,[codes])));
  assert.equal(results.filter(r=>r[0].action==='alert').length,1);
  assert.equal(results.filter(r=>r[0].action==='unchanged').length,5);
  const first=(await restricted(latest))[0];
  assert.deepEqual(first.codes,codes);
  const restarted=new pg.Pool({connectionString,max:1,statement_timeout:10000});
  try{
   const c=await restarted.connect();
   try{
    await c.query('SET ROLE payment_incident_worker');
    assert.equal((await c.query(latest)).rows[0].incident_id,first.incident_id);
    assert.deepEqual((await c.query(record,[[...codes].reverse()])).rows,[{action:'unchanged',incident_id:first.incident_id}]);
    assert.equal((await c.query(record,[[]])).rows[0].action,'recovered');
    assert.deepEqual((await c.query(latest)).rows[0].codes,[]);
   }finally{c.release();}
  }finally{await restarted.end();}
  assert.equal((await pool.query('SELECT count(*) AS n FROM commercial.payment_report_incidents')).rows[0].n,'2');
  assert.deepEqual(await snapshot(),before);
 }finally{await pool.end();}
});
