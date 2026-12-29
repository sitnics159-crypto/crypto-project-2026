import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import {isEmbeddedMobileAuth,authRetryRequested} from '../account/browser-auth.mjs';
import { createNeonAccount, createSubscriptionReader } from './neon-account.mjs';
import { createSepoliaHttpServer } from './sepolia-http.mjs';

const users = new Map([
  ['alice', { id: 'subject-alice', emailVerified: true }],
  ['bob', { id: 'subject-bob', emailVerified: true }],
  ['unverified', { id: 'subject-unverified', emailVerified: false }]
]);

async function setup(t, startTestCheckout) {
  const calls = [];
  const reads = [];
  const now = Date.now();
  let subscriptionRow = {
    plan: 'pro', status: 'active', starts_at: new Date(now - 3600000), ends_at: new Date(now + 3600000)
  };
  let databaseUnavailable = false;
  const origin = 'https://account.example';
  const loadSubscription = createSubscriptionReader({
    async query(sql, parameters) {
      reads.push(parameters);
      assert.match(sql, /i\.issuer = \$1 AND i\.subject = \$2/);
      if (databaseUnavailable) throw new Error('fixture database unavailable');
      if (parameters[1] === 'subject-bob') return { rows: [] };
      return { rows: Array.isArray(subscriptionRow) ? subscriptionRow : subscriptionRow ? [subscriptionRow] : [] };
    }
  }, 'https://configured-provider.example/neondb/auth');
  const account = createNeonAccount({
    startTestCheckout, origin, assets: new Map([['/account', { body: '<h1>Account fixture</h1>', headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }], ['/account.js', { body: '/* fixture */', headers: { 'content-type': 'text/javascript' } }]]), loadSubscription,
    async proxy(request, path) {
      calls.push({ path, url: request.url, authorization: request.headers.get('authorization') });
      if (path === 'email-otp/request-password-reset') return Response.json({ success: true });
      if (path === 'email-otp/reset-password') {
        return Response.json({ code: 'INVALID_OTP' }, { status: 400 });
      }
      if (path === 'sign-in/email') {
        const input = await request.json();
        const user = users.get(input.email);
        if (!user || input.password !== 'fixture-password') return Response.json({}, { status: 401 });
        const headers = new Headers();
        headers.append('set-cookie', 'fixture=' + input.email + '; HttpOnly; Secure; SameSite=Lax');
        headers.append('set-cookie', 'extra=1; Secure');
        return Response.json({ user }, { headers });
      }
      const id = request.headers.get('cookie')?.split('=')[1];
      if (path === 'sign-out') {
        users.has(id) && revoked.add(id);
        return Response.json({ success: true });
      }
      if (id === 'outage') return Response.json({}, { status: 502 });
      if (id === 'mismatch') return Response.json({
        user: users.get('alice'), session: { userId: 'subject-bob' }
      });
      const user = revoked.has(id) ? null : users.get(id);
      return Response.json(user ? { user, session: { userId: user.id } } : null);
    }
  });
  const revoked = new Set();
  const server = createSepoliaHttpServer({ account: { origin, handle: account } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (path, options) => fetch('http://127.0.0.1:' + server.address().port + path, options);
  const post = (path, value, headers = {}) => request(path, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(value)
  });
  const subscription = (cookie, extra = {}) =>
    request('/api/account/subscription', { headers: { cookie: 'fixture=' + cookie, ...extra } });
  const setSubscription = row => { subscriptionRow = row; };
  return { request, post, subscription, reads, calls, setSubscription, setDatabaseUnavailable: value => { databaseUnavailable = value; } };
}

test('session and subscription ownership use the current verified provider subject', async t => {
  const { request, post, subscription, reads, calls } = await setup(t);
  assert.equal((await request('/healthz')).status, 200);
  assert.equal((await subscription('none')).status, 401);
  assert.equal((await subscription('unverified')).status, 403);
  assert.equal((await subscription('mismatch')).status, 401);
  assert.equal((await subscription('outage')).status, 503);
  assert.deepEqual(reads, []);
  assert.equal((await post('/api/auth/sign-in/email', { email: 'alice', password: 'wrong' })).status, 401);
  const login = await post('/api/auth/sign-in/email', { email: 'alice', password: 'fixture-password' });
  assert.equal(login.status, 200);
  assert.equal(login.headers.getSetCookie().length, 2);
  const alice = await subscription('alice', { authorization: 'Bearer ignored', 'x-user-id': 'subject-bob' });
  assert.equal(alice.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await alice.json(), { plan: 'pro' });
  assert.deepEqual(await (await subscription('bob')).json(), { plan: 'free' });
  assert.deepEqual(reads.map(values => values[1]), ['subject-alice', 'subject-bob']);
  assert.equal(calls.at(-1).authorization, null);
  assert.match(calls.at(-1).url, /disableCookieCache=true$/);
  assert.equal((await post('/api/auth/sign-out', {}, { cookie: 'fixture=alice' })).status, 200);
  assert.equal((await subscription('alice')).status, 401);
});

test('origin, route, method and body restrictions precede provider and database access', async t => {
  const { request, post, subscription, reads, calls } = await setup(t);
  assert.equal((await post('/api/auth/sign-in/email', {}, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await subscription('alice', { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await request('/api/account/subscription?userId=subject-alice')).status, 404);
  assert.equal((await post('/api/auth/admin/list-users', {})).status, 404);
  assert.equal((await post('/api/account/subscription', {})).status, 405);
  assert.equal((await post('/api/auth/sign-in/email', { password: 'x'.repeat(9000) })).status, 413);
  assert.deepEqual(calls, []);
  assert.deepEqual(reads, []);
});

test('one session falls back to Free when a subscription is cancelled or its term ends', async t => {
  const { post, subscription, reads, setSubscription } = await setup(t);
  const login = await post('/api/auth/sign-in/email', { email: 'alice', password: 'fixture-password' });
  assert.equal(login.status, 200);
  assert.match(login.headers.getSetCookie()[0], /^fixture=alice;/);

  const expectPlan = async plan => {
    const response = await subscription('alice');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { plan });
  };
  await expectPlan('pro');

  // The active-only database query returns no row after cancellation.
  setSubscription(null);
  await expectPlan('free');

  const now = Date.now();
  const active = { plan: 'pro', status: 'active', starts_at: new Date(now - 3600000), ends_at: new Date(now + 3600000) };
  setSubscription(active);
  await expectPlan('pro');

  // An expired subscription might still have the active status in the database.
  setSubscription({ ...active, ends_at: new Date(now - 1000) });
  await expectPlan('free');
  assert.deepEqual(reads.map(([, subject]) => subject), Array(4).fill('subject-alice'));
});

test('account reports Basic and Enterprise for a verified owner with a current subscription', async t => {
  const { subscription, setSubscription } = await setup(t);
  const now = Date.now();
  for (const plan of ['basic', 'enterprise']) {
    setSubscription({ plan, status: 'active', starts_at: new Date(now - 1000), ends_at: new Date(now + 60000) });
    const owner = await subscription('alice');
    assert.equal(owner.status, 200);
    assert.deepEqual(await owner.json(), { plan });
    assert.deepEqual(await (await subscription('bob')).json(), { plan: 'free' });
  }
});

test('disabled account explains its status and keeps its API unavailable', async t => {
  const server = createSepoliaHttpServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const tracked = await fetch(origin + '/account?utm_source=chatgpt.com');
  assert.equal(tracked.status, 503);
  assert.match(await tracked.text(), /Аккаунт пока недоступен/);
  const page = await fetch(origin + '/account');
  assert.equal(page.status, 503);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  assert.match(await page.text(), /Аккаунт пока недоступен/);
  assert.equal((await fetch(origin + '/api/account/subscription')).status, 404);
  assert.equal((await fetch(origin + '/api/auth/get-session')).status, 404);
});

test('password recovery accepts only same-origin posts on its two managed endpoints', async t => {
  const { request, post, calls, reads } = await setup(t);
  const start = '/api/auth/email-otp/request-password-reset';
  const finish = '/api/auth/email-otp/reset-password';
  assert.equal((await request(start)).status, 405);
  assert.equal((await post(finish, {}, { origin: 'https://elsewhere.example' })).status, 403);
  for (const email of ['alice', 'unknown']) {
    const response = await post(start, { email });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { success: true });
  }
  const invalid = await post(finish, { email: 'alice', otp: '000000', password: 'unused-test-password' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get('set-cookie'), null);
  assert.deepEqual(calls.map(call => call.path), [
    'email-otp/request-password-reset', 'email-otp/request-password-reset', 'email-otp/reset-password'
  ]);
  assert.deepEqual(reads, []);
});

test('refund shortens paid term without revoking earlier paid access in the same session', async t => {
  const { post, subscription, setSubscription, reads } = await setup(t);
  const login = await post('/api/auth/sign-in/email', { email: 'alice', password: 'fixture-password' });
  assert.equal(login.status, 200);
  const now = Date.now();
  const row = { plan: 'pro', status: 'active', starts_at: new Date(now - 60*86400000), ends_at: new Date(now + 31*86400000) };
  const expectPlan = async plan => {
    const response = await subscription('alice');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { plan });
  };
  setSubscription(row);
  await expectPlan('pro');
  setSubscription({ ...row, ends_at: new Date(now + 86400000) });
  await expectPlan('pro');
  setSubscription({ ...row, ends_at: new Date(now - 1000) });
  await expectPlan('free');
  assert.deepEqual(reads.map(([, subject]) => subject), Array(3).fill('subject-alice'));
});


test('account landing accepts tracking queries without relaxing API or script routes', async t => {
  const { request, calls, reads } = await setup(t);
  for (const path of ['/account', '/account?utm_source=chatgpt.com', '/account?utm_source=chatgpt.com&utm_medium=referral']) {
    const page = await request(path);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.match(await page.text(), /Account fixture/);
  }
  assert.equal((await request('/account.js?utm_source=chatgpt.com')).status, 404);
  assert.equal((await request('/api/auth/get-session?utm_source=chatgpt.com')).status, 404);
  assert.equal((await request('/api/account/subscription?utm_source=chatgpt.com')).status, 404);
  assert.deepEqual(calls, []);
  assert.deepEqual(reads, []);
});


test('test checkout is disabled by default', async t => {
 const { post, calls, reads } = await setup(t);
 assert.equal((await post('/api/account/test-checkout', {plan:'pro'}, {cookie:'fixture=bob'})).status, 404);
 assert.deepEqual(calls, []);
 assert.deepEqual(reads, []);
});
test('test checkout trusts only a verified session and fixed server catalog', async t => {
 const started = [];
 const {post, request} = await setup(t, async input => {
   started.push(input);
   return {id:'cs_test_fixture',url:'https://checkout.stripe.com/c/pay/cs_test_fixture',livemode:false};
 });
 const path = '/api/account/test-checkout';
 const bob = {cookie:'fixture=bob'};
 assert.equal((await request(path)).status,405);
 assert.equal((await post(path,{plan:'pro'})).status,401);
 assert.equal((await post(path,{plan:'pro'},{cookie:'fixture=unverified'})).status,403);
 assert.equal((await post(path,{plan:'pro'},{cookie:'fixture=mismatch'})).status,401);
 assert.equal((await post(path,{plan:'pro'},{cookie:'fixture=alice'})).status,409);
 assert.equal((await post(path,{plan:'pro',amountCents:1},bob)).status,400);
 assert.equal((await post(path,{plan:'basic'},bob)).status,400);
 assert.equal((await post(path,{plan:'pro'},{...bob,origin:'https://other.example'})).status,403);
 assert.deepEqual(started,[]);
 const response = await post(path,{plan:'pro'},{...bob,'x-user-id':'subject-alice'});
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'no-store');
 assert.deepEqual(await response.json(),{url:'https://checkout.stripe.com/c/pay/cs_test_fixture',mode:'test'});
 assert.deepEqual(started,[{subject:'subject-bob',planId:'pro',amountCents:2900,currency:'usd'}]);
});
test('checkout rejects live mode and external redirects', async t => {
 let session = {id:'cs_test_fixture',url:'https://other.example/pay',livemode:false};
 const {post} = await setup(t,async()=>session);
 const checkout = ()=>post('/api/account/test-checkout',{plan:'pro'},{cookie:'fixture=bob'});
 assert.equal((await checkout()).status,503);
 session = {id:'cs_live_fixture',url:'https://checkout.stripe.com/pay',livemode:true};
 assert.equal((await checkout()).status,503);
});

test('ambiguous and corrupt subscription rows block checkout and recover from authoritative state', async t => {
 const started=[];
 const {subscription,post,setSubscription,setDatabaseUnavailable}=await setup(t,async input=>{
  started.push(input);
  return {id:'cs_test_fixture',url:'https://checkout.stripe.com/c/pay/cs_test_fixture',livemode:false};
 });
 const now=Date.now();
 const row={plan:'pro',status:'active',starts_at:new Date(now-1000),ends_at:new Date(now+60000)};
 const checkout=()=>post('/api/account/test-checkout',{plan:'pro'},{cookie:'fixture=alice'});
 const expectUnavailable=async()=>{
  for(const response of [await subscription('alice'),await checkout()]){
   assert.equal(response.status,503);
   assert.equal(response.headers.get('cache-control'),'no-store');
   assert.deepEqual(await response.json(),{error:'unavailable'});
  }
  assert.deepEqual(started,[]);
 };
 setSubscription(row);
 assert.deepEqual(await (await subscription('alice')).json(),{plan:'pro'});
 setDatabaseUnavailable(true);
 await expectUnavailable();
 setDatabaseUnavailable(false);
 assert.deepEqual(await (await subscription('alice')).json(),{plan:'pro'});
 for(const invalid of [[row,row],{...row,plan:'unknown'},{...row,starts_at:new Date(NaN)},{...row,ends_at:row.starts_at},{...row,ends_at:null},{...row,status:'pending'}]){
  setSubscription(invalid);
  await expectUnavailable();
 }
 setSubscription(row);
 assert.deepEqual(await (await subscription('alice')).json(),{plan:'pro'});
 assert.equal((await checkout()).status,409);
 setSubscription({...row,ends_at:new Date(now-1)});
 assert.deepEqual(await (await subscription('alice')).json(),{plan:'free',testCheckout:true});
 assert.equal((await checkout()).status,200);
 assert.deepEqual(started,[{subject:'subject-alice',planId:'pro',amountCents:2900,currency:'usd'}]);
});

test('entitlements preview is private, server-derived and never enables paid features', async t => {
 const {request,post,setSubscription,setDatabaseUnavailable}=await setup(t);
 const path='/api/account/entitlements';
 const get=(id,extra={})=>request(path,{headers:{cookie:'fixture='+id,...extra}});
 const expect=async(id,features)=>{
  const response=await get(id,{'x-user-id':'subject-alice','x-plan':'enterprise'});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(await response.json(),{mode:'preview',paidFeaturesEnabled:false,features});
 };
 const none={advancedAnalytics:false,professionalPdf:false,corporateReports:false};
 const pro={advancedAnalytics:true,professionalPdf:true,corporateReports:false};
 assert.equal((await get('none')).status,401);
 assert.equal((await get('unverified')).status,403);
 assert.equal((await get('mismatch')).status,401);
 assert.equal((await get('outage')).status,503);
 assert.equal((await get('alice',{'sec-fetch-site':'cross-site'})).status,403);
 assert.equal((await request(path+'?plan=enterprise')).status,404);
 assert.equal((await post(path,{})).status,405);
 await expect('alice',pro);
 await expect('bob',none);
 setDatabaseUnavailable(true);
 assert.equal((await get('alice')).status,503);
 setDatabaseUnavailable(false);
 await expect('alice',pro);
 const now=Date.now();
 const row={plan:'business',status:'active',starts_at:new Date(now-1000),ends_at:new Date(now+60000)};
 setSubscription(row);
 await expect('alice',{advancedAnalytics:true,professionalPdf:true,corporateReports:true});
 setSubscription({...row,ends_at:new Date(now-1)});
 await expect('alice',none);
 setSubscription([row,row]);
 assert.equal((await get('alice')).status,503);
 setSubscription(null);
 await expect('alice',none);
});


test('wallet entry shares verified managed session, fails closed after sign-out', async () => {
 const origin='https://account.example';let signedIn=true,verified=true,bindings=0;
 const assets=new Map([['/account/wallet/',{body:'wallet fixture',headers:{'cache-control':'no-store'}}]]);
 const config={origin,assets,googleEnabled:true,bindIdentity:async()=>{bindings++;},loadSubscription:async()=>{throw Error('wallet must not read subscriptions');},proxy:async(request,path)=>{
 if(path==='sign-out'){signedIn=false;return Response.json({success:true});}
 assert.equal(path,'get-session');assert.match(request.url,/disableCookieCache=true$/);
 return Response.json(signedIn&&request.headers.get('cookie')==='fixture=alice'?{user:{id:'alice',emailVerified:verified},session:{userId:'alice'}}:null);
 }};
 const handler=createNeonAccount(config);
 const open=(cookie='fixture=alice',extra={})=>handler(new Request(origin+'/account/wallet/',{headers:{cookie,...extra}}));
 const missing=await open('');assert.equal(missing.status,303);assert.equal(missing.headers.get('location'),origin+'/account?next=wallet');assert.equal(missing.headers.get('cache-control'),'no-store');assert.equal(await missing.text(),'');
 assert.equal((await open('fixture=alice',{'sec-fetch-site':'cross-site'})).status,403);
 verified=false;assert.equal((await open()).status,403);verified=true;
 const first=await open();assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'no-store');assert.equal(await first.text(),'wallet fixture');
 assert.equal((await open()).status,200);assert.equal(bindings,2);
 await handler(new Request(origin+'/api/auth/sign-out',{method:'POST',headers:{origin,cookie:'fixture=alice','content-type':'application/json'},body:'{}'}));
 assert.equal((await open()).status,303);
 signedIn=true;
 const disabled=createNeonAccount({...config,googleEnabled:false});assert.equal((await disabled(new Request(origin+'/account/wallet/',{headers:{cookie:'fixture=alice'}}))).status,503);
});


test('wallet tracking query never bypasses managed session or extends API query policy', async () => {
 const origin='https://account.example';let calls=0;
 const handler=createNeonAccount({origin,googleEnabled:true,bindIdentity:async()=>{},assets:new Map([['/account/wallet/',{body:'wallet',headers:{'cache-control':'no-store'}}]]),proxy:async request=>{calls++;assert.equal(new URL(request.url).search,'?disableCookieCache=true');return Response.json(request.headers.get('cookie')==='fixture=alice'?{user:{id:'alice',emailVerified:true},session:{userId:'alice'}}:null);}});
 const get=(suffix,cookie='fixture=alice',headers={})=>handler(new Request(origin+suffix,{headers:{cookie,...headers}}));
 for(const suffix of ['?utm_source=chatgpt.com','?utm_source=chatgpt.com&utm_medium=link']){
 assert.equal((await get('/account/wallet/'+suffix)).status,200);
 const missing=await get('/account/wallet/'+suffix,'');assert.equal(missing.status,303);assert.equal(missing.headers.get('location'),origin+'/account?next=wallet');
 }
 const before=calls;
 for(const suffix of ['?userId=bob','?utm_source=a&utm_source=b','?utm_source=a&redirect=https://other.example','?neon_auth_session_verifier=x','?utm_source=%3Cscript%3E'])assert.equal((await get('/account/wallet/'+suffix)).status,404);
 assert.equal((await get('/api/account/subscription?utm_source=chatgpt.com')).status,404);
 assert.equal((await get('/api/auth/get-session?utm_source=chatgpt.com')).status,404);
 assert.equal((await get('/account/wallet/?utm_source=chatgpt.com','fixture=alice',{'sec-fetch-site':'cross-site'})).status,403);
 const external=await get('/account/wallet/?utm_source=chatgpt.com','',{'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'});assert.equal(external.status,303);assert.equal(external.headers.get('location'),origin+'/account?next=wallet');assert.equal(calls,before);
 assert.equal((await get('/api/account/subscription','')).status,401);
});


test('isolated Google session allows read-only wallet but never commercial operations', async () => {
 const origin='https://account.example';let signedIn=true,verified=true,banned=false,mismatch=false,commercialCalls=0;
 const forbidden=async()=>{commercialCalls++;throw Error('commercial access forbidden');};
 const handler=createNeonAccount({origin,identityOnly:true,googleEnabled:true,bindIdentity:forbidden,loadSubscription:forbidden,startTestCheckout:forbidden,assets:new Map([['/account/wallet/',{body:'public wallet',headers:{'cache-control':'no-store'}}]]),proxy:async(request,path)=>{
 if(path==='sign-out'){signedIn=false;return Response.json({success:true});}
 if(path==='sign-in/social')return Response.json({url:'https://accounts.google.com/'});
 assert.equal(path,'get-session');assert.equal(new URL(request.url).search,'?disableCookieCache=true');
 return Response.json(signedIn&&request.headers.get('cookie')==='fixture=alice'?{user:{id:'alice',emailVerified:verified,banned},session:{userId:mismatch?'bob':'alice'}}:null);
 }});
 const get=(path,cookie='fixture=alice',extra={})=>handler(new Request(origin+path,{headers:{cookie,...extra}}));
 const post=(path,body)=>handler(new Request(origin+path,{method:'POST',headers:{origin,cookie:'fixture=alice','content-type':'application/json'},body:JSON.stringify(body)}));
 assert.equal((await post('/api/auth/sign-in/social',{provider:'google',callbackURL:origin+'/account'})).status,200);
 assert.equal((await post('/api/auth/sign-in/social',{provider:'google',callbackURL:'https://attacker.example/'})).status,400);
 assert.equal((await get('/account/wallet/','')).status,303);
 assert.equal((await get('/account/wallet/','fixture=alice',{'sec-fetch-site':'cross-site'})).status,403);
 verified=false;assert.equal((await get('/account/wallet/')).status,403);verified=true;
 banned=true;assert.equal((await get('/account/wallet/')).status,403);banned=false;
 mismatch=true;assert.equal((await get('/account/wallet/')).status,303);mismatch=false;
 assert.equal((await get('/account/wallet/?utm_source=chatgpt.com')).status,200);
 assert.equal((await get('/account/wallet/')).status,200);
 assert.equal((await get('/api/account/subscription')).status,503);
 assert.equal((await get('/api/account/entitlements')).status,503);
 assert.equal((await post('/api/account/test-checkout',{plan:'pro'})).status,404);
 await post('/api/auth/sign-out',{});assert.equal((await get('/account/wallet/')).status,303);
 assert.equal(commercialCalls,0);
});

test('owner finance status denies non-owners and never reports test money', async () => {
 const origin='https://account.example'; let user={id:'alice',email:'owner@example.com',emailVerified:true};
 let active=true; let commercialCalls=0;
 const forbidden=async()=>{commercialCalls++;throw Error('commercial access forbidden');};
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',assets:new Map(),loadSubscription:forbidden,bindIdentity:forbidden,proxy:async()=>Response.json(active?{user,session:{userId:user.id}}:null)});
 const get=(headers={})=>handler(new Request(origin+'/api/account/finance',{headers}));
 const response=await get();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 const data=await response.json();assert.equal(data.revenue,null);assert.equal(data.investments,null);assert.equal(data.coverage,'unverified');
 user.email='other@example.com';assert.equal((await get()).status,403);
 user.email='owner@example.com';user.emailVerified=false;assert.equal((await get()).status,403);
 user.emailVerified=true;user.banned=true;assert.equal((await get()).status,403);
 user.banned=false;assert.equal((await get({'sec-fetch-site':'cross-site'})).status,403);
 active=false;assert.equal((await get()).status,401);
 assert.equal(commercialCalls,0);
});

test('manual Paynet metadata remains owner-only and never counts as payment', async () => {
 const {parseManualPaynet}=await import('./neon-account.mjs');
 const fixture={last4:'1234',wallet:'123456789',beneficiary:'Test Owner',mdlIban:'MD24AG000225100013104168',mdlBic:'AGRNMD2X',eurIban:'GB82WEST12345698765432',eurBic:'WESTGB22'};
 // Generate valid fictional Moldovan IBAN check digits instead of depending on a real account.
 const base='MD00TEST0000000000000000';
 let rem=0;for(const ch of base.slice(4)+base.slice(0,4))for(const digit of /[A-Z]/.test(ch)?String(ch.charCodeAt(0)-55):ch)rem=(rem*10+Number(digit))%97;
 fixture.mdlIban='MD'+String(98-rem).padStart(2,'0')+base.slice(4);
 const manualPaynet=parseManualPaynet(JSON.stringify(fixture));assert.ok(manualPaynet);
 assert.equal(parseManualPaynet(JSON.stringify({...fixture,cvv:'123'})),null);
 assert.equal(parseManualPaynet(JSON.stringify({...fixture,last4:'1234567890123456'})),null);
 assert.equal(parseManualPaynet(JSON.stringify({...fixture,mdlIban:'MD00'+fixture.mdlIban.slice(4)})),null);
 const origin='https://account.example';let user={id:'alice',email:'owner@example.com',emailVerified:true};
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',manualPaynet,assets:new Map(),proxy:async()=>Response.json({user,session:{userId:user.id}})});
 const get=()=>handler(new Request(origin+'/api/account/finance'));
 const response=await get();assert.equal(response.status,200);const result=await response.json();
 assert.equal(result.manualPaynet.last4,'1234');assert.equal(result.channels.card,'manual_transfer_only');assert.equal(result.revenue,null);
 user.email='other@example.com';const denied=await get();assert.equal(denied.status,403);assert.equal((await denied.text()).includes(fixture.wallet),false);
});

test('finance reader restricts source and validates amounts',async()=>{
 const {createFinanceReader}=await import('./neon-account.mjs');
 let query='';const row={channel:'ton',currency:'USDT',decimals:6,purpose:'sponsorship',receipt_count:'1',amount_atomic:'1234567'};
 const read=createFinanceReader({query:async sql=>{query=sql;return {rows:[row]};}});
 assert.equal((await read())[0].amountAtomic,'1234567');assert.match(query,/FROM owner_finance\.totals/);
 for(const channel of ['bank_transfer','licensed_payment_provider']) {
   Object.assign(row,{channel,currency:'USD',decimals:2,purpose:'revenue',amount_atomic:'2900'});
   assert.deepEqual((await read())[0],{channel,currency:'USD',decimals:2,purpose:'revenue',count:'1',amountAtomic:'2900'});
 }
 row.currency='EUR';await assert.rejects(read);
 row.currency='USD';row.decimals=6;await assert.rejects(read);
 row.decimals=2;row.amount_atomic='-1';await assert.rejects(read);
});
test('finance ledger owner only and fails closed',async()=>{
 const origin='https://account.example';let user={id:'alice',email:'owner@example.com',emailVerified:true};let calls=0,fail=false;
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',assets:new Map(),proxy:async()=>Response.json({user,session:{userId:user.id}}),loadFinance:async()=>{calls++;if(fail)throw Error();return [];}});
 const get=()=>handler(new Request(origin+'/api/account/finance'));
 let result=await(await get()).json();assert.deepEqual(result.ledger,{status:'available',totals:[]});assert.equal(result.revenue,null);
 fail=true;result=await(await get()).json();assert.equal(result.ledger.status,'unavailable');
 user.email='other@example.com';assert.equal((await get()).status,403);assert.equal(calls,2);
});

test('mobile wallet OAuth is blocked before proxy; normal browser uses fixed retry URL', async t => {
  const origin = 'https://account.example';
  const calls = [];
  const account = createNeonAccount({origin, googleEnabled:true, assets:new Map([
    ['/account',{body:'account fixture',headers:{'content-type':'text/html','cache-control':'no-store'}}]
  ]), proxy:async (request,path) => {
    calls.push({path, body:await request.json()});
    return Response.json({url:'https://accounts.google.com/'});
  }});
  const server = createSepoliaHttpServer({account:{origin,handle:account}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const data={provider:'google',callbackURL:origin+'/account',errorCallbackURL:origin+'/account?auth=retry'};
  const post=(ua,body=data)=>fetch(base+'/api/auth/sign-in/social',{method:'POST',headers:{origin,'content-type':'application/json','user-agent':ua},body:JSON.stringify(body)});
  const okx='Mozilla/5.0 (Linux; Android 12; Mobile; wv) AppleWebKit/537.36 Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 OKXWallet';
  const chrome='Mozilla/5.0 (Linux; Android 12; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
  const blocked=await post(okx);
  assert.equal(blocked.status,400);
  assert.deepEqual(await blocked.json(),{error:'external_browser_required'});
  assert.equal(calls.length,0);
  assert.equal((await post(chrome,{...data,errorCallbackURL:'https://attacker.example/'})).status,400);
  assert.equal(calls.length,0);
  assert.equal((await post(chrome)).status,200);
  assert.deepEqual(calls,[{path:'sign-in/social',body:data}]);
  const retry=await fetch(base+'/account?auth=retry');
  assert.equal(retry.status,200);
  assert.equal(await retry.text(),'account fixture');
  const invalid=await fetch(base+'/account?neon_auth_session_verifier=invalid',{redirect:'manual'});
  assert.equal(invalid.status,303);
  assert.equal(invalid.headers.get('location'),origin+'/account?auth=retry');
  assert.equal(calls.length,1);
});
test('Google OAuth compatibility guard distinguishes mobile WebViews from normal browsers',()=>{
 const android='Mozilla/5.0 (Linux; Android 12; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
 const webview='Mozilla/5.0 (Linux; Android 12; Mobile; wv) AppleWebKit/537.36 Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';
 const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
 assert.equal(isEmbeddedMobileAuth(webview),true);
 assert.equal(isEmbeddedMobileAuth(android+' OKXWallet'),true);
 assert.equal(isEmbeddedMobileAuth(android,true),true);
 assert.equal(isEmbeddedMobileAuth(iphone+' Mobile/15E148'),true);
 assert.equal(isEmbeddedMobileAuth(android),false);
 assert.equal(isEmbeddedMobileAuth(iphone+' Version/17.0 Mobile/15E148 Safari/604.1'),false);
 assert.equal(isEmbeddedMobileAuth('Mozilla/5.0 (Windows NT 10.0) Chrome/126.0.0.0 Safari/537.36',true),false);
 assert.equal(isEmbeddedMobileAuth(),false);
});
test('OAuth failure is an instruction to retry, never proof of login',()=>{
 assert.equal(authRetryRequested('?auth=retry'),true);
 assert.equal(authRetryRequested('?error=state_mismatch'),true);
 assert.equal(authRetryRequested('?checkout=success'),false);
 assert.equal(authRetryRequested(''),false);
});

test('report summary owner-only and isolated from existing ledger errors',async()=>{
 const origin='https://account.example';let user={id:'alice',email:'owner@example.com',emailVerified:true};let calls=0,fail=false;
 const summary={currency:'USD',unpaidCount:'0',settledCount:'1',grossCents:'4900',reconciledCount:'1',expenseCents:'1000',taxCents:'500',netCents:'3400',ownerCents:'1666',projectCents:'1734'};
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',assets:new Map(),proxy:async()=>Response.json({user,session:{userId:user.id}}),loadFinance:async()=>[],loadReportFinance:async()=>{calls++;if(fail)throw Error();return summary;}});
 const get=()=>handler(new Request(origin+'/api/account/finance'));
 let result=await(await get()).json();assert.deepEqual(result.reports,{status:'available',summary});
 fail=true;result=await(await get()).json();assert.deepEqual(result.reports,{status:'unavailable',summary:null});assert.equal(result.ledger.status,'available');
 user.email='another@example.com';assert.equal((await get()).status,403);assert.equal(calls,2);
});


test('actual versioned wallet entry URLs load via HTTP without exposing protected routes', async t => {
 const origin='https://account.example';
 const {readFile}=await import('node:fs/promises');
 const html=await readFile(new URL('../wallet/index.html',import.meta.url),'utf8');
 const headers={'content-type':'text/javascript; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
 const assets=new Map([['/account/wallet/',{body:html,headers:{'content-type':'text/html','cache-control':'no-store'}}]]);
 const entries=['tron-owner-ui.mjs','preview-ui.mjs'];
 for(const name of [...entries,'tron-signing.mjs'])assets.set('/account/wallet/'+name,{body:await readFile(new URL('../wallet/'+name,import.meta.url),'utf8'),headers});
 let sessionReads=0;
 const handler=createNeonAccount({origin,assets,googleEnabled:true,tronChallenge:{},walletRegistry:{},proxy:async()=>{sessionReads++;return Response.json(null);}});
 const server=createSepoliaHttpServer({account:{origin,handle:handler}});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const get=(path,options)=>fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual',...options});
 for(const name of entries){
  const src=[...html.matchAll(/src="([.][^"]+)"/g)].map(m=>m[1]).find(v=>v.startsWith('./'+name+'?'));
  assert.ok(src,'versioned entry exists in actual HTML: '+name);
  const target=new URL(src,origin+'/account/wallet/');
  const response=await get(target.pathname+target.search);
  assert.equal(response.status,200,target.href);
  assert.equal(response.headers.get('content-type'),headers['content-type']);
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(await response.text(),assets.get(target.pathname).body);
  assert.equal((await get(target.pathname)).status,200);
  for(const query of ['?v=invalid',target.search+'&v=1',target.search+'&userId=owner','?utm_source=chatgpt.com'])
   assert.equal((await get(target.pathname+query)).status,404);
 }
 for(const path of ['/account/wallet/?v=1','/account/wallet/tron-signing.mjs?v=1','/account/wallet/not-allowed.mjs?v=1','/api/account/wallet/ownership?v=1','/api/auth/get-session?v=1'])
  assert.equal((await get(path)).status,404,path);
 for(const path of ['/api/account/tron/challenge?v=1','/api/account/tron/verify?v=1']){
  const response=await get(path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
  assert.equal(response.status,404,path);
 }
 assert.equal(sessionReads,0);
 const document=await get('/account/wallet/');
 assert.equal(document.status,303);
 assert.equal(document.headers.get('location'),origin+'/account?next=wallet');
});

test('TRON code exchange never creates ownership outside the original owner session',async()=>{
 const {createTronSessionChallenge}=await import('../commercial/tron-owner-proof.mjs');
 const {TRON_OWNER}=await import('../wallet/tron-signing.mjs');
 const origin='https://account.example';let records=0,sessionReads=0;
 const handler=createNeonAccount({origin,assets:new Map(),googleEnabled:true,financeOwnerEmail:'owner@example.com',
  tronChallenge:createTronSessionChallenge(),walletRegistry:{record:async()=>{records++;}},proxy:async request=>{
   sessionReads++;const cookie=request.headers.get('cookie');
   if(!cookie)return Response.json(null);
   const id=cookie==='owner-a'?'a':cookie==='owner-b'?'b':'other';
   return Response.json({user:{id,email:id==='other'?'other@example.com':'owner@example.com',emailVerified:true},session:{id,userId:id}});
  }});
 const post=(path,body,cookie='',source=origin)=>handler(new Request(origin+'/api/account/tron/'+path,{method:'POST',headers:{origin:source,'content-type':'application/json',cookie},body:JSON.stringify(body)}));
 assert.equal((await post('challenge',{address:TRON_OWNER})).status,401);
 assert.equal((await post('challenge',{address:TRON_OWNER},'other')).status,403);
 const challenge=await (await post('challenge',{address:TRON_OWNER},'owner-a')).json();
 assert.match(challenge.code,/^[0-9a-f]{16}$/);
 const before=sessionReads;
 assert.equal((await post('handoff',{code:challenge.code},'','https://other.example')).status,403);
 assert.equal((await post('handoff?v=1',{code:challenge.code})).status,404);
 assert.deepEqual(await (await post('handoff',{code:challenge.code})).json(),{message:challenge.message,expiresAt:challenge.expiresAt});
 const invalid='0x'+'00'.repeat(65);
 assert.deepEqual(await (await post('handoff',{code:challenge.code,signature:invalid})).json(),{received:true,verified:false});
 assert.equal(sessionReads,before);assert.equal(records,0);
 assert.equal((await post('verify',{address:TRON_OWNER,code:challenge.code})).status,401);
 assert.equal((await post('verify',{address:TRON_OWNER,code:challenge.code},'owner-b')).status,409);
 assert.equal((await post('verify',{address:TRON_OWNER,code:challenge.code},'owner-a')).status,403);
 assert.equal(records,0);
});


test('personal wallet preview reuses owner session and never reads the original registry or ledger', async()=>{
 const origin='https://account.example';
 let user={id:'subject-owner',email:'owner@example.com',emailVerified:true};
 let active=true;
 const forbidden=async()=>{throw Error('original wallet must not be accessed');};
 const personalFiatSnapshots=JSON.stringify([{provider:'paypal',currency:'USD',balanceMinor:'0',source:'account_screen',observedAt:'2020-01-01T00:00:00.000Z'}]);
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',assets:new Map(),proxy:async()=>Response.json(active?{user,session:{userId:user.id}}:null),loadSubscription:forbidden,loadFinance:forbidden,walletRegistry:{read:forbidden},personalFiatSnapshots});
 const request=(method='GET',query='',headers={})=>handler(new Request(origin+'/api/account/wallet/personal-preview'+query,{method,headers:{origin,...headers}}));
 const ok=await request();assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'no-store');
 const view=await ok.json();assert.equal(view.walletId,'settlement-wallet-v1');assert.equal(view.paymentsEnabled,false);assert.equal(view.assets.length,5);assert.ok(view.assets.every(item=>item.balanceAtomic===null&&item.recipient===null));assert.equal(view.fiatExternalSnapshots[0].balanceMinor,'0');assert.equal(view.fiatExternalSnapshots[0].providerVerified,false);assert.equal(view.fiatExternalSnapshots[1].balanceMinor,null);assert.ok(view.fiatExternalSnapshots.every(x=>!x.contributesToBalance&&!x.contributesToRevenue));
 assert.equal((await request('POST')).status,405);assert.equal((await request('GET','?x=1')).status,404);assert.equal((await request('GET','',{origin:'https://wrong.example'})).status,403);
 user={...user,email:'other@example.com'};assert.equal((await request()).status,403);
 user={...user,email:'owner@example.com',banned:true};assert.equal((await request()).status,403);
 user={...user,banned:false,emailVerified:false};assert.equal((await request()).status,403);
 active=false;assert.equal((await request()).status,401);
});


test('personal wallet HTML is protected by existing owner authentication',async()=>{
 const origin='https://account.example';let user={id:'subject-owner',email:'owner@example.com',emailVerified:true};let active=true;
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',assets:new Map(),proxy:async()=>Response.json(active?{user,session:{userId:user.id}}:null)});
 const request=(query='')=>handler(new Request(origin+'/account/wallet/personal/'+query,{headers:{origin}}));
 assert.equal((await request('?utm_source=chatgpt.com')).status,200);
 for(const query of ['?x=1','?utm_source=a&utm_source=b','?utm_source=%3Cscript%3E','?utm_source=a&x=1']) assert.equal((await request(query)).status,404);
 const preview = (query='?utm_source=chatgpt.com') => handler(new Request(origin+'/api/account/wallet/personal-preview'+query,{headers:{origin}}));
 assert.equal((await preview()).status,200);
 for(const query of ['?x=1','?utm_source=a&utm_source=b','?utm_source=%3Cscript%3E','?utm_source=a&x=1']) assert.equal((await preview(query)).status,404);
 const originalUser=user;
 user={...user,email:'other@example.com'};
 assert.equal((await preview()).status,403);
 user=originalUser;
 active=false;
 assert.equal((await preview()).status,401);
 active=true;
 const ok=await request();assert.equal(ok.status,200);assert.match(ok.headers.get('content-type'),/text\/html/);assert.equal(ok.headers.get('cache-control'),'no-store');assert.match(ok.headers.get('content-security-policy'),/frame-ancestors 'none'/);const body=await ok.text();assert.match(body,/Личный кошелёк/);assert.match(body,/<h1>CryptoS Wallet2027<\/h1>/);assert.match(body,/<title>CryptoS Wallet2027<\/title>/);assert.match(body,/Не подключено/);assert.match(body,/Bybit/);assert.match(body,/PayPal Personal → maib Visa \/ Mastercard/);assert.match(body,/Баланс PayPal не импортируется/);assert.match(body,/Bitcoin Mainnet · резерв/);assert.match(body,/href="https:\/\/www\.paypal\.com\/myaccount\/money\/"/);assert.doesNotMatch(body,/<script|owner@example\.com|<form|<input/);
 user={...user,email:'other@example.com'};assert.equal((await request()).status,403);
 active=false;assert.equal((await request()).status,303);assert.equal((await request('?utm_source=chatgpt.com')).status,303);
});


test('personal ownership routes are owner-only; public balance follows verified proof only',async()=>{
 const origin='https://account.example';let active=true,registryOK=true,verified=false,reads=0;
 let user={id:'owner',email:'owner@example.com',emailVerified:true};
 const proof={ownershipVerified:true,scope:'personal_wallet_ownership_only',asset:'TON',rail:'ton-mainnet',address:'fixture',paymentsEnabled:false,financialActivation:false,persisted:false,contributesToBalance:false};
 const handler=createNeonAccount({origin,googleEnabled:true,identityOnly:true,financeOwnerEmail:user.email,assets:new Map(),proxy:async()=>Response.json(active?{user,session:{id:'session-owner',userId:user.id}}:null),walletRegistry:{async readExistingPersonalRecipients(id){assert.equal(id,'owner');if(!registryOK)throw Error('unavailable');return []; }},personalAddressProofs:{issue(id){assert.equal(id,'session-owner');return {message:'fixture'};},async verify(){return verified?proof:{ownershipVerified:false};}},personalBalanceReader:async p=>{assert.equal(p,proof);reads++;return [{status:'public_indexed',amount:'1.25',asset:'TON',contributesToBalance:false},{status:'unavailable',amount:null,asset:'USDT',contributesToBalance:false}];}});
 const call=(path,body={asset:'TON',proof:{}},opts={})=>handler(new Request(origin+'/api/account/wallet/personal-proof/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body),...opts}));
 assert.equal((await call('challenge')).status,200);
 assert.equal((await call('verify?utm_source=x')).status,404);
 assert.equal((await call('verify',{}, {method:'GET',body:undefined})).status,405);
 assert.equal((await call('verify',{}, {headers:{origin:'https://other.example','content-type':'application/json'}})).status,403);
 assert.equal((await call('verify',{}, {body:'{bad json'})).status,400);
 assert.equal((await call('verify',{asset:'USDT',proof:{}})).status,400);assert.equal((await call('verify')).status,403);assert.equal(reads,0);
 verified=true;const ok=await call('verify');assert.equal(ok.status,200);const result=await ok.json();assert.equal(reads,1);assert.equal(result.publicBalances[0].amount,'1.25');assert.equal(result.publicBalances[0].contributesToBalance,false);assert.equal(result.publicBalances[1].asset,'USDT');assert.equal(result.paymentsEnabled,false);assert.equal(result.persisted,false);
 registryOK=false;assert.equal((await call('verify')).status,503);registryOK=true;
 user={...user,emailVerified:false};assert.equal((await call('verify')).status,403);
 user={...user,emailVerified:true,email:'other@example.com'};assert.equal((await call('verify')).status,403);
 active=false;assert.equal((await call('verify')).status,401);assert.equal(reads,1);
});

 test('personal WalletConnect button and relay CSP require owner authentication, project ID and existing bundle',async()=>{
 const origin='https://account.example';
 const user={id:'owner',email:'owner@example.com',emailVerified:true};let active=true;
 const config={origin,googleEnabled:true,financeOwnerEmail:user.email,identityOnly:true,proxy:async()=>Response.json(active?{user,session:{id:'session',userId:user.id}}:null),walletRegistry:{readExistingPersonalRecipients:async()=>[]},personalAddressProofs:{},personalWalletConnectProjectId:'ab'.repeat(16)};
 const request=()=>new Request(origin+'/account/wallet/personal/',{headers:{origin}});
 const disabled=createNeonAccount({...config,assets:new Map()});let off=await disabled(request());assert.doesNotMatch(await off.text(),/personal-wc-start/);assert.doesNotMatch(off.headers.get('content-security-policy'),/relay.walletconnect/);
 const enabled=createNeonAccount({...config,assets:new Map([['/account/wallet/walletconnect-bundle.mjs',{body:'fixture',headers:{'content-type':'text/javascript'}}]])});
 const ok=await enabled(request());assert.equal(ok.status,200);assert.match(await ok.text(),/personal-wc-start/);assert.match(ok.headers.get('content-security-policy'),/wss:\/\/relay\.walletconnect\.com/);assert.match(ok.headers.get('content-security-policy'),/script-src 'self'/);active=false;assert.equal((await enabled(request())).status,303);
 });

import { createPersonalWatchReader as readConfiguredPublicWatch } from '../settlement-wallet/personal-public-watch.mjs';
import { USDT_MASTER as personalWatchUsdtMaster } from '../wallet/ton-preview.mjs';
test('standalone watch reuses old Ethereum RPC only when primary fails and checks chain',async()=>{
 const address='0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf';
 const calls=[];
 const read=readConfiguredPublicWatch({PERSONAL_WALLET_WATCH_ETH:address},{fetcher:async (url,options)=>{
  calls.push(url);
  if(url.startsWith('https://eth.blockscout.com/'))return new Response('',{status:503});
  assert.equal(url,'https://ethereum-rpc.publicnode.com');
  const req=JSON.parse(options.body);
  if(req.method==='eth_chainId')return Response.json({jsonrpc:'2.0',id:1,result:'0x1'});
  assert.equal(req.method,'eth_getBalance');assert.deepEqual(req.params,[address.toLowerCase(),'latest']);
  return Response.json({jsonrpc:'2.0',id:1,result:'0xde0b6b3a7640000'});
 }});
 const [result]=await read();assert.equal(calls.length,3);assert.equal(result.amount,'1');assert.equal(result.source,'Ethereum RPC (PublicNode)');assert.equal(result.contributesToBalance,false);
 const [wrongChain]=await readConfiguredPublicWatch({PERSONAL_WALLET_WATCH_ETH:address},{fetcher:async url=>url.includes('blockscout')?new Response('',{status:503}):Response.json({jsonrpc:'2.0',id:1,result:'0x5'})})();
 assert.equal(wrongChain.status,'unavailable');
});
test('standalone watch uses old TonAPI parser for TON and USDT, no zero on failure',async()=>{
 const raw='0:'+'ab'.repeat(32);const bytes=Buffer.alloc(36);bytes[0]=0x51;Buffer.from(raw.slice(2),'hex').copy(bytes,2);
 let crc=0;for(const b of bytes.subarray(0,34)){crc^=b<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}bytes.writeUInt16BE(crc,34);
 const address=bytes.toString('base64url');
 const result=await readConfiguredPublicWatch({PERSONAL_WALLET_WATCH_TON:address},{fetcher:async url=>{
  if(url.startsWith('https://toncenter.com/'))return new Response('',{status:503});
  const base='https://tonapi.io/v2/accounts/'+encodeURIComponent(raw);
  if(url===base)return Response.json({address:raw,status:'active',balance:500000000});
  assert.equal(url,base+'/jettons/'+encodeURIComponent(personalWatchUsdtMaster));
  return Response.json({balance:'1250000',jetton:{address:personalWatchUsdtMaster,decimals:6},wallet_address:{address:'0:'+'cd'.repeat(32)}});
 }})();
 assert.deepEqual(result.map(x=>[x.asset,x.amount,x.source]),[['TON','0.5','TonAPI'],['USDT','1.25','TonAPI']]);
 assert.ok(result.every(x=>x.contributesToBalance===false));
 const missing=await readConfiguredPublicWatch({PERSONAL_WALLET_WATCH_TON:address},{fetcher:async()=>new Response('',{status:404})})();
 assert.ok(missing.every(x=>x.amount===null&&x.status==='unavailable'));
});

test('only two matching provider observations can report absence of a USDT wallet',async()=>{
 const raw='0:'+'ab'.repeat(32);const bytes=Buffer.alloc(36);bytes[0]=0x51;Buffer.from(raw.slice(2),'hex').copy(bytes,2);
 let crc=0;for(const b of bytes.subarray(0,34)){crc^=b<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}bytes.writeUInt16BE(crc,34);
 const address=bytes.toString('base64url');
 const read=async(confirmed=true)=>readConfiguredPublicWatch({PERSONAL_WALLET_WATCH_TON:address},{fetcher:async url=>{
  if(url.includes('toncenter.com/api/v3/jetton/wallets?'))return Response.json({jetton_wallets:[]});
  if(url.includes('tonapi.io/')&&url.includes('/jettons/'))return Response.json({error:confirmed?'account '+raw+' has no jetton wallet '+personalWatchUsdtMaster:'provider unavailable'},{status:404});
  return new Response('',{status:503});
 }})();
 const ok=(await read()).find(x=>x.asset==='USDT');assert.equal(ok.status,'public_no_token_wallet');assert.equal(ok.amount,'0');assert.equal(ok.contributesToBalance,false);
 const unknown=(await read(false)).find(x=>x.asset==='USDT');assert.equal(unknown.status,'unavailable');assert.equal(unknown.amount,null);
});

import { generateKeyPairSync as mobileKeyPair, sign as mobileSign } from 'node:crypto';
import { createPersonalTonWatchProof } from '../settlement-wallet/personal-ton-watch-proof.mjs';
import { proofDigest as mobileDigest, DOMAIN as legacyTonDomain, PERSONAL_WATCH_DOMAIN } from '../commercial/ton-owner-proof.mjs';
import { keeperLinks, keeperProof } from '../settlement-wallet/personal-ton-watch-ui.mjs';

test('standalone mobile TON proof is owner-only, scoped to configured recipient, domain and session; never persists or activates payments',async()=>{
 const raw='0:'+'ab'.repeat(32),bytes=Buffer.alloc(36);bytes[0]=0x51;Buffer.from(raw.slice(2),'hex').copy(bytes,2);
 let crc=0;for(const b of bytes.subarray(0,34)){crc^=b<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}bytes.writeUInt16BE(crc,34);
 const address=bytes.toString('base64url'),origin='https://'+PERSONAL_WATCH_DOMAIN;
 const {publicKey,privateKey}=mobileKeyPair('ed25519');
 let now=1000, keyCalls=0;
 const api=createPersonalTonWatchProof({address,clock:()=>now,resolveTrustedKey:async a=>{assert.equal(a,raw);keyCalls++;return publicKey.export({format:'der',type:'spki'}).subarray(-32);}});
 const handler=createNeonAccount({origin,assets:new Map(),googleEnabled:true,identityOnly:true,financeOwnerEmail:'owner@example.com',personalTonWatchProof:api,
  personalWatchReader:async()=>[{asset:'TON',status:'public_indexed',amount:'0',source:'TonAPI'}],
  proxy:async r=>{const cookie=r.headers.get('cookie');return Response.json(cookie?{user:{id:'u',emailVerified:true,email:cookie==='other'?'other@example.com':'owner@example.com'},session:{userId:'u',id:cookie}}:null);},
  loadSubscription:async()=>{throw Error('not allowed');}});
 const call=(path,body,cookie='owner',source=origin)=>handler(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{cookie,origin:source,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}));
 const prefix='/api/account/wallet/personal-ton-proof/';
 assert.equal((await call(prefix+'challenge',{},'')).status,401);
 assert.equal((await call(prefix+'challenge',{},'other')).status,403);
 assert.equal((await call(prefix+'challenge',{},'owner','https://evil.example')).status,403);
 assert.equal((await call(prefix+'challenge',{address})).status,400);
 assert.equal((await call('/api/account/wallet/personal-proof/challenge',{})).status,404);
 const page=await call('/account/wallet/personal/');assert.match(await page.text(),/Подключить Tonkeeper/);assert.match(page.headers.get('content-security-policy'),/https:\/\/bridge\.tonapi\.io/);
 const {payload}=await (await call(prefix+'challenge',{})).json();
 const signature=domain=>{const proof={timestamp:now,domain:{value:domain,lengthBytes:Buffer.byteLength(domain)},payload};proof.signature=mobileSign(null,mobileDigest(raw,proof,{allowCandidate:true,domain}),privateKey).toString('base64');return {address:raw,network:'-239',proof};};
 assert.equal((await call(prefix+'verify',signature(legacyTonDomain))).status,403);
 assert.equal((await call(prefix+'verify',{...signature(PERSONAL_WATCH_DOMAIN),network:'-3'})).status,403);
 assert.equal((await call(prefix+'verify',{...signature(PERSONAL_WATCH_DOMAIN),address:'0:'+'cd'.repeat(32)})).status,403);
 assert.equal((await call(prefix+'verify',signature(PERSONAL_WATCH_DOMAIN),'second-session')).status,403);
 assert.equal(keyCalls,0);
 const result=await (await call(prefix+'verify',signature(PERSONAL_WATCH_DOMAIN))).json();assert.deepEqual(result,{ownershipVerified:true,financialActivation:false,persisted:false,scope:'personal_watch_signature_only'});
 assert.equal((await call(prefix+'verify',signature(PERSONAL_WATCH_DOMAIN))).status,403);
 assert.match(await (await call('/account/wallet/personal/')).text(),/Владение TON подтверждено для текущей сессии/);
 assert.doesNotMatch(await (await call('/account/wallet/personal/',undefined,'second-session')).text(),/Владение TON подтверждено для текущей сессии/);
 now+=3601;assert.equal(api.isVerified('owner'),false);
});
test('mobile link restricts wallet origin, Mainnet and proof-only request',()=>{
 const payload='435032303237544f'+'ab'.repeat(24), origin='https://'+PERSONAL_WATCH_DOMAIN;
 const request={manifestUrl:origin+'/account/wallet/personal/tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload}]};
 const url='https://app.tonkeeper.com/ton-connect?v=2&id='+'a'.repeat(64)+'&r='+encodeURIComponent(JSON.stringify(request));
 assert.match(keeperLinks(url,payload,origin).native,/^tonkeeper-tc:\/\//);
 assert.throws(()=>keeperLinks(url.replace('app.tonkeeper.com','evil.example'),payload,origin));
 assert.throws(()=>keeperLinks(url,'bad',origin));
 assert.equal(keeperProof({account:{chain:'-3',address:'0:'+'ab'.repeat(32)},connectItems:{tonProof:{proof:{payload}}}},payload),null);
 assert.equal(keeperProof({account:{chain:'-239',address:'0:'+'ab'.repeat(32)},connectItems:{tonProof:{proof:{payload}}}},payload).proof.payload,payload);
});


test('personal USD endpoint is owner-only, read-only, standalone and uncached',async()=>{
  const origin='https://account.example';
  let user={id:'owner',email:'owner@example.com',emailVerified:true}, calls=0;
  let storeReads=0,proofReads=0;
  const opts={origin,identityOnly:true,googleEnabled:true,financeOwnerEmail:'owner@example.com',
    assets:new Map(),proxy:async()=>Response.json(user?{user,session:{id:'fixture',userId:user.id}}:null),
    personalWalletStore:{readUsdSnapshots:async id=>{assert.equal(id,'owner');storeReads++;return [];}},
    personalFiatOwnerService:{restore:async id=>{assert.equal(id,'owner');proofReads++;return true;}},
    personalUsdApi:{read:async()=>{calls++;return {currency:'USD',mode:'read_only',total:null};}}};
  const handler=createNeonAccount(opts);
  const route=origin+'/api/account/wallet/personal-usd';
  const res=await handler(new Request(route));
  assert.equal(res.status,200); assert.equal(res.headers.get('cache-control'),'no-store');
  const result=await res.json();
  assert.equal(result.cardProcessing.providerAuthorized,false);assert.equal(result.cardProcessing.paymentExecutionEnabled,false);assert.equal(result.cardProcessing.bankDetails.status,'not_provided');
  assert.equal(result.total,null);assert.equal(result.independent.ownerProofStatus,'saved');assert.equal(result.independent.verifiedBalance,null);assert.equal(result.independent.providerDependency,'optional');
  const tracked=await handler(new Request(route+'?utm_source=chatgpt.com'));
  assert.equal(tracked.status,200);assert.equal(tracked.headers.get('cache-control'),'no-store');
  assert.equal((await tracked.json()).independent.verifiedBalance,null);
  for(const query of ['?provider=kraken','?utm_source=chatgpt.com&provider=kraken','?utm_source=chatgpt.com&utm_source=other','?utm_source=%2Fsecret','?utm_medium=chat'])assert.equal((await handler(new Request(route+query))).status,404);
  assert.equal((await handler(new Request(route+'?utm_source=chatgpt.com',{headers:{origin:'https://other.example'}}))).status,403);
  assert.equal((await handler(new Request(route,{method:'POST'}))).status,405);
  assert.equal((await handler(new Request(route,{headers:{origin:'https://other.example'}}))).status,403);
  assert.equal((await createNeonAccount({...opts,identityOnly:false})(new Request(route))).status,404);
  user.email='other@example.com'; assert.equal((await handler(new Request(route))).status,403);
  user.email='owner@example.com';user.emailVerified=false; assert.equal((await handler(new Request(route))).status,403);
  user.emailVerified=true;user.banned=true; assert.equal((await handler(new Request(route))).status,403);
  user=null;assert.equal((await handler(new Request(route))).status,401);
  assert.equal((await handler(new Request(route+'?utm_source=chatgpt.com'))).status,401);
  assert.equal(calls,2);assert.equal(storeReads,2);assert.equal(proofReads,2);
});

test('independent USD remains readable when optional provider fails',async()=>{
 const origin='https://account.example';
 const user={id:'fixture',email:'owner@example.com',emailVerified:true};
 const handler=createNeonAccount({origin,identityOnly:true,googleEnabled:true,financeOwnerEmail:user.email,assets:new Map(),
  proxy:async()=>Response.json({user,session:{id:'session',userId:user.id}}),
  personalWalletStore:{readUsdSnapshots:async()=>[]},personalFiatOwnerService:{restore:async()=>true},
  personalUsdApi:{read:async()=>{throw Error('provider error');}}});
 const response=await handler(new Request(origin+'/api/account/wallet/personal-usd'));
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.independent.ledgerStatus,'available');
 assert.equal(result.independent.ownerSignaturePreviouslyVerified,true);
 assert.equal(result.independent.verifiedBalance,null);
 assert.equal(result.externalStatus,'unavailable');
});

test('standalone own USD key is scoped, owner-bound, read-only and not forwarded to other routes',async t=>{
 const {createHash,randomBytes}=await import('node:crypto');
 const {createPersonalUsdKeyAuthorizer}=await import('../settlement-wallet/personal-usd-api.mjs');
 const key=randomBytes(32).toString('hex');
 const authorization='Bearer '+key;
 const ownerId='fixture-subject';
 const origin='https://account.example';
 const config={PERSONAL_USD_API_KEY_ENABLED:'true',PERSONAL_USD_API_KEY_SHA256:createHash('sha256').update(key).digest('hex'),PERSONAL_USD_API_OWNER_SUBJECT:ownerId};
 let reads=0,evidenceReads=0,proof=true,proxyCalls=0;
 const handler=createNeonAccount({origin,identityOnly:true,googleEnabled:true,financeOwnerEmail:'owner@example.com',assets:new Map(),
  personalUsdKeyAuthorizer:createPersonalUsdKeyAuthorizer(config),personalUsdApi:{read:async()=>{throw Error('must not call external reader');}},
  personalWalletStore:{readUsdSnapshots:async id=>{assert.equal(id,ownerId);reads++;return [];},readUsdReceiptEvidence:async id=>{assert.equal(id,ownerId);evidenceReads++;return {status:'evidence_review_only',recordCount:'0',reviewRequiredEvidenceMinor:'0',contributesToBalance:false};}},personalFiatOwnerService:{restore:async id=>{assert.equal(id,ownerId);return proof;}},
  proxy:async req=>{proxyCalls++;assert.equal(req.headers.has('authorization'),false);return Response.json(null);}});
 const path='/api/account/wallet/personal-usd';
 const make=(suffix='',headers={authorization},method='GET')=>new Request(origin+path+suffix,{headers,method});
 assert.equal((await handler(make('',{authorization:'Bearer invalid'}))).status,401);
 assert.equal((await handler(make('?utm_source=chatgpt.com'))).status,401);
 assert.equal((await handler(make('',{authorization,origin:'https://other.example'}))).status,403);
 assert.equal((await handler(make('',{authorization},'POST'))).status,405);
 assert.equal(reads,0);assert.equal(evidenceReads,0);assert.equal(proxyCalls,0);
 let response=await handler(make());assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 let body=await response.json();assert.equal(body.scope,'usd:read');assert.equal(body.total,null);assert.equal(body.independent.verifiedBalance,null);assert.equal(body.paymentsEnabled,false);assert.equal(body.transfersEnabled,false);assert.deepEqual(body.providers,[]);assert.equal(evidenceReads,1);assert.deepEqual(body.independent.receiptEvidence,{status:'evidence_review_only',recordCount:'0',reviewRequiredEvidenceMinor:'0',contributesToBalance:false});assert.ok(!JSON.stringify(body).includes(ownerId));
 proof=false;assert.equal((await handler(make())).status,403);proof=true;
 const server=createSepoliaHttpServer({personalOnly:true,account:{origin,handle:handler}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const local='http://127.0.0.1:'+server.address().port;
 response=await fetch(local+path,{headers:{authorization}});assert.equal(response.status,200);
 assert.equal((await fetch(local+'/api/account/wallet/personal-preview',{headers:{authorization}})).status,401);
 assert.equal((await fetch(local+'/api/account/finance',{headers:{authorization}})).status,404);
 assert.equal(proxyCalls,1);
});

test('ETH operations owner access', async () => {
  const origin = 'https://wallet.example.com';
  const route = origin +
    '/api/account/wallet/personal-eth-operations';

  let user = {
    id: 'owner',
    email: 'owner@example.com',
    emailVerified: true
  };

  let reads = 0;

  const opts = {
    origin,
    identityOnly: true,
    googleEnabled: true,
    financeOwnerEmail: 'owner@example.com',
    assets: new Map(),
    proxy: async () => Response.json(user ? {
      user,
      session: {id:'fixture', userId:user.id}
    } : null),
    personalEthOperations: {
      list: async id => {
        assert.equal(id, 'owner');
        reads++;
        return [];
      }
    }
  };

  const handler = createNeonAccount(opts);

  const response = await handler(new Request(route));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {operations:[]});

  assert.equal((await handler(new Request(route,{
    method:'POST'
  }))).status,405);

  assert.equal((await handler(new Request(route,{
    headers:{origin:'https://other.example'}
  }))).status,403);

  assert.equal((await handler(new Request(
    route+'?owner_id=other'
  ))).status,404);

  user.email = 'other@example.com';
  assert.equal((await handler(new Request(route))).status,403);

  user.email = 'owner@example.com';
  user.emailVerified = false;
  assert.equal((await handler(new Request(route))).status,403);

  user.emailVerified = true;
  user.banned = true;
  assert.equal((await handler(new Request(route))).status,403);

  user.banned = false;

  const unavailable = createNeonAccount({
    ...opts,
    personalEthOperations:null
  });

  assert.equal((await unavailable(new Request(route))).status,503);

  user = null;
  assert.equal((await handler(new Request(route))).status,401);

  assert.equal(reads,1);
});
