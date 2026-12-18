import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {createNeonAccount} from '../server/neon-account.mjs';
import {createSepoliaHttpServer} from '../server/sepolia-http.mjs';
let origin, account;
const holder={};
const server=createSepoliaHttpServer({account:holder});
server.listen(0,'127.0.0.1');
await once(server,'listening');
origin='http://127.0.0.1:'+server.address().port;
const email='fixture@example.invalid',password='fixture-password-123',subject='fixture-subject';
let registered=false,verified=false,loggedIn=false,otpSent=false,subscription=null,checkoutCalls=0;
const user=()=>({id:subject,email,emailVerified:verified,name:'Fixture',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
const session=()=>({id:'fixture-session',userId:subject,token:'fixture-token',expiresAt:new Date(Date.now()+3600000).toISOString(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
const json=(body,status=200)=>Response.json(body,{status});
const html=await readFile(new URL('../account/index.html',import.meta.url));
const script=await readFile(new URL('../dist/account.js',import.meta.url));
account=createNeonAccount({origin,assets:new Map([
 ['/account',{body:html,headers:{'content-type':'text/html','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}}],
 ['/account.js',{body:script,headers:{'content-type':'text/javascript'}}]
]),loadSubscription:async id=>{assert.equal(id,subject);return subscription;},
startTestCheckout:async input=>{assert.deepEqual(input,{subject,planId:'pro',amountCents:2900,currency:'usd'});checkoutCalls++;return {id:'cs_test_fixture',url:'https://checkout.stripe.com/c/pay/cs_test_fixture',livemode:false};},
proxy:async(request,path)=>{
 if(path==='get-session')return json(loggedIn?{user:user(),session:session()}:null);
 const body=await request.json();
 if(path==='sign-up/email'){assert.equal(body.email,email);assert.equal(body.password,password);registered=true;return json({user:user(),token:null});}
 if(path==='email-otp/send-verification-otp'){assert.ok(registered);assert.equal(body.email,email);otpSent=true;return json({success:true});}
 if(path==='email-otp/verify-email'){assert.ok(otpSent);assert.equal(body.email,email);assert.equal(body.otp,'123456');verified=true;return json({status:true,user:user(),token:null});}
 if(path==='sign-in/email'){assert.ok(registered&&verified);assert.equal(body.email,email);assert.equal(body.password,password);loggedIn=true;return json({user:user(),token:'fixture-token',redirect:false});}
 if(path==='sign-out'){loggedIn=false;return json({success:true});}
 throw Error('Unexpected fixture route: '+path);
}});
Object.assign(holder,{origin,handle:account});
let browser;
try{
 browser=await chromium.launch();
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  registered=false;verified=false;loggedIn=false;otpSent=false;subscription=null;checkoutCalls=0;
  const page=await browser.newPage({viewport});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.route('https://checkout.stripe.com/**',r=>r.fulfill({contentType:'text/html',body:'<h1>Sandbox checkout fixture</h1>'}));
  const status=page.locator('#status');
  const waitStatus=async text=>{await status.filter({hasText:text}).waitFor({timeout:15000});};
  const fill=async()=>{await page.locator('#credentials input[name=email]').fill(email);await page.locator('#credentials input[name=password]').fill(password);};
  await page.goto(origin+'/account');
  await waitStatus('Войдите или создайте аккаунт');
  assert.equal(await page.locator('#test-checkout').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr-panel').isVisible(),false);
  await fill();await page.locator('#signup').click();
  await waitStatus('Для завершения регистрации');
  await page.locator('#send-code').click();await waitStatus('Код отправлен');
  await page.locator('#verification input').fill('123456');
  await page.locator('#verification button[type=submit], #verification button:not([type])').click();
  await waitStatus('Войдите или создайте аккаунт');
  await fill();await page.locator('#credentials button[value=signin]').click();
  await waitStatus('Тариф по данным сервера: Free');
  assert.equal(await page.locator('#entitlements').isVisible(),true);
  assert.equal(await page.locator('#feature-pdf').innerText(),'Не предусмотрено тарифом');
  await page.locator('#test-checkout-qr').click();
  await page.locator('#test-checkout-qr-canvas').waitFor();
  assert.equal(checkoutCalls,1);
  assert.equal(await page.locator('#test-checkout-qr-canvas').evaluate(canvas=>{const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;return pixels.some((v,i)=>i%4===0&&v===0);}),true);
  await page.locator('#test-checkout-qr').click();
  await page.locator('#test-checkout-qr-canvas').waitFor();
  assert.equal(checkoutCalls,1);
  await page.locator('#test-checkout').click();
  await page.waitForURL('https://checkout.stripe.com/**');
  assert.equal(checkoutCalls,1);
  await page.goto(origin+'/account?checkout=success');
  await waitStatus('Подтверждение оплаты ещё не получено');
  assert.match(await status.innerText(),/Free/);
  // Simulate committed server-side payment evidence; no Stripe call or database mutation.
  subscription={plan:'pro',status:'active',startsAtMs:Date.now()-1000,endsAtMs:Date.now()+60000};
  await page.locator('#refresh-plan').click();await waitStatus('Professional');
  assert.equal(await page.locator('#test-checkout').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr-panel').isVisible(),false);
  assert.equal(await page.locator('#feature-pdf').innerText(),'Предусмотрено тарифом');
  assert.equal(await page.locator('#feature-corporate').innerText(),'Не предусмотрено тарифом');
  const unavailable=route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"unavailable"}'});
  await page.route('**/api/account/entitlements',unavailable);
  await page.locator('#refresh-plan').click();
  await page.locator('#entitlements-status').filter({hasText:'Не удалось проверить'}).waitFor();
  assert.equal(await page.locator('#entitlements').isVisible(),false);
  assert.equal(await page.locator('#feature-pdf').textContent(),'');
  await page.unroute('**/api/account/entitlements',unavailable);
  await page.locator('#refresh-plan').click();
  await page.locator('#entitlements').waitFor();
  assert.equal(await page.locator('#feature-pdf').innerText(),'Предусмотрено тарифом');
  // Simulate an unavailable subscription database via the server's HTTP response.
  await page.route('**/api/account/subscription',unavailable);
  await page.locator('#refresh-plan').click();
  await waitStatus('Подписка временно недоступна');
  assert.equal(await page.locator('#entitlements').isVisible(),false);
  assert.equal(await page.locator('#test-checkout').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr-panel').isVisible(),false);
  assert.equal(await page.locator('#refresh-plan').isVisible(),true);
  await page.unroute('**/api/account/subscription',unavailable);
  // The bounded automatic read retry restores the confirmed plan without reload.
  await waitStatus('Professional');
  assert.equal(await page.locator('#feature-pdf').innerText(),'Предусмотрено тарифом');
  assert.equal(checkoutCalls,1);
  const disconnected=route=>route.abort('internetdisconnected');
  await page.route('**/api/account/subscription',disconnected);
  await page.locator('#refresh-plan').click();
  await waitStatus('Подписка временно недоступна');
  await page.unroute('**/api/account/subscription',disconnected);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await waitStatus('Professional');
  assert.equal(await page.locator('#test-checkout').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr-panel').isVisible(),false);
  assert.equal(checkoutCalls,1);
  await page.reload();await waitStatus('Professional');
  subscription={...subscription,endsAtMs:Date.now()-1};
  await page.locator('#refresh-plan').click();await waitStatus('Тариф по данным сервера: Free');
  assert.equal(await page.locator('#feature-pdf').innerText(),'Не предусмотрено тарифом');
  await page.locator('#signout').click();await waitStatus('Войдите или создайте аккаунт');
  assert.equal(await page.locator('#entitlements').isVisible(),false);
  assert.equal(await page.locator('#feature-pdf').textContent(),'');
  assert.equal(await page.locator('#test-checkout').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr').isVisible(),false);
  assert.equal(await page.locator('#test-checkout-qr-panel').isVisible(),false);
  assert.equal(await page.locator('#refresh-plan').isVisible(),false);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Account browser lifecycle passed at '+viewport.width+'px (offline fixtures)');
 }
 // Mobile wallet navigation uses the same verified Google session, without calling real OAuth.
 let googleSession=null;
 const googleHtml=html.toString().replace('<html lang="ru">','<html lang="ru" data-google-auth="enabled">');
 holder.handle=createNeonAccount({origin,googleEnabled:true,assets:new Map([
   ['/account',{body:googleHtml,headers:{'content-type':'text/html','cache-control':'no-store'}}],
   ['/account.js',{body:script,headers:{'content-type':'text/javascript'}}],
   ['/account/wallet/',{body:'<h1>Wallet fixture</h1>',headers:{'content-type':'text/html','cache-control':'no-store'}}]
 ]),bindIdentity:async()=>{},loadSubscription:async()=>{throw Error('Commercial database unavailable');},
 proxy:async(request,path)=>{assert.equal(path,'get-session');return json(googleSession);}});
 const ua='Mozilla/5.0 (Linux; Android 11; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
 const embedded=await browser.newPage({userAgent:ua+' Tonkeeper',viewport:{width:390,height:844}});
 await embedded.goto(origin+'/account/wallet/');
 await embedded.waitForURL('**/account?next=wallet');
 await embedded.locator('#external-browser-help').waitFor();
 assert.equal(await embedded.locator('#google-signin').isVisible(),false);
 assert.equal(await embedded.locator('#external-browser-url').inputValue(),origin+'/account?next=wallet');
 await embedded.close();
 const ordinary=await browser.newPage({userAgent:ua,viewport:{width:390,height:844}});
 await ordinary.goto(origin+'/account/wallet/');
 await ordinary.waitForURL('**/account?next=wallet');
 await ordinary.locator('#google-signin').waitFor();
 googleSession={user:{...user(),emailVerified:true},session:session()};
 // Simulate successful return to the unchanged provider callback URL in this tab.
 await ordinary.goto(origin+'/account');
 await ordinary.waitForURL('**/account/wallet/');
 await ordinary.getByRole('heading',{name:'Wallet fixture'}).waitFor();
 await ordinary.close();
 // A rejected automatic return must stop at the account and leave an explicit link.
 const retry=await browser.newPage({userAgent:ua,viewport:{width:390,height:844}});
 let attempts=0;
 await retry.route('**/account/wallet/',route=>{attempts++;return route.fulfill({status:303,headers:{location:origin+'/account?next=wallet'}});});
 await retry.goto(origin+'/account?next=wallet');
 await retry.locator('#session-wallet').waitFor();
 await retry.locator('#status').filter({hasText:'Вход выполнен. Подписка временно недоступна'}).waitFor();
 assert.equal(attempts,1);
 assert.equal(await retry.locator('#session-wallet').getAttribute('href'),'/account/wallet/');
 await retry.close();
 console.log('Mobile wallet return, embedded-browser guard and loop prevention passed (offline fixtures)');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
