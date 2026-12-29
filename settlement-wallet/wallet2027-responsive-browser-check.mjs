import {chromium} from 'playwright';
import {renderPersonalWalletPage} from './page.mjs';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {usdCardProcessingStatus} from './usd-card-processing-status.mjs';
const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const opts={hideTon:true,standaloneEthAddress:'0x'+'1'.repeat(40),standaloneBtcAddress:address,ethPersisted:true,btcPersisted:true,btcProofEnabled:true};
// Local fixture only: no production sessions, keys, wallet extension access, or transfers.
const server=createServer(async(req,res)=>{
 const path=req.url;
 if(path==='/full'||path==='/direct'){res.setHeader('content-type','text/html; charset=utf-8');res.end(renderPersonalWalletPage(null,path==='/full',path==='/full'?'a'.repeat(32):'',[],path==='/full'?{verified:true,persisted:true}:null,opts));return;}
 if(path==='/api/account/wallet/personal-usd'){assert.equal(req.method,'GET');res.setHeader('content-type','application/json');res.end(JSON.stringify({currency:'USD',cardProcessing:usdCardProcessingStatus()}));return;}
 if(path==='/api/account/wallet/personal-usd/funding-session'){
  assert.equal(req.method,'POST');
  let body='';for await(const chunk of req)body+=chunk;
  const input=JSON.parse(body);
  assert.deepEqual(Object.keys(input),['requestId']);
  assert.match(input.requestId,/^[0-9a-f-]{36}$/i);
  res.statusCode=503;
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({error:'provider_not_authorized'}));return;
 }
 const files={'/account/wallet/personal/personal-usd-card-ui.mjs':'settlement-wallet/personal-usd-card-ui.mjs','/account/wallet/personal/personal-proof-ui.mjs':'settlement-wallet/personal-proof-ui.mjs','/account/wallet/personal/personal-ton-watch-ui.mjs':'settlement-wallet/personal-ton-watch-ui.mjs','/account/wallet/personal/keeper-btc-discovery.mjs':'wallet/keeper-btc-discovery.mjs'};
 if(files[path]){res.setHeader('content-type','text/javascript');res.end(await readFile(files[path]));return;}
 if(path==='/account/wallet/walletconnect-bundle.mjs'){res.setHeader('content-type','text/javascript');res.end('export async function startBitcoinPreflight(){throw Error("walletconnect_unavailable")}');return;}
 res.statusCode=401;res.end('{}');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
for(const mobile of [false,true]){
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},isMobile:mobile,hasTouch:mobile,userAgent:mobile?'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36':undefined});
 await context.route('https://unpkg.com/**',r=>r.fulfill({body:'',contentType:'application/javascript'}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const path of ['/full','/direct']){
 await page.goto('http://127.0.0.1:'+server.address().port+path);
 await page.waitForFunction(()=>document.getElementById('personal-btc-keeper-launch').textContent.includes('Keeper'));
 await page.waitForTimeout(150);
 await page.waitForFunction(()=>!document.querySelector('#personal-btc-start').disabled);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 for(const id of ['personal-btc-start','personal-btc-unisat-start','personal-btc-metamask-start',...(path==='/full'?['personal-btc-mobile-start']:[])]){
  await page.locator('#'+id).click();
  await page.waitForFunction(id=>!document.getElementById(id).disabled,id);
  const status=page.locator(id.includes('mobile')?'#personal-btc-mobile-attempt':'#personal-btc-attempt');
  await status.waitFor({state:'visible'});
  assert.match(await page.locator('#personal-state-BTC').textContent(),/подтверждено/);
 }
 if(path==='/full'){
  await page.locator('#personal-proof-start-ETH').click();
  assert.match(await page.locator('#personal-proof-status-ETH').textContent(),/сохранено/);
  assert.match(await page.locator('#personal-state-ETH').textContent(),/подтверждено/);
  await page.locator('#personal-ton-watch-start').click();
  await page.waitForFunction(()=>!document.querySelector('#personal-ton-watch-start').disabled);
  assert.match(await page.locator('#personal-ton-watch-status').textContent(),/сохранено/);
 }
 for(const [id,expected] of [['usd-bank-details-check','не предоставлены'],['usd-card-deposit-check','Средства не списаны'],['usd-card-payout-check','Перевод не создан']]) {
  await page.locator('#'+id).click();
  await page.waitForFunction(expected=>document.getElementById('usd-card-finance-status').textContent.includes(expected),expected);
  assert.equal(await page.locator('#'+id).isEnabled(),true);
 }
 for(const id of ['usd-qr-deposit','usd-card-deposit']){
  await page.locator('#'+id).click();
  await page.waitForFunction(()=>document.getElementById('usd-card-finance-status').textContent.includes('не авторизовано'));
  assert.equal(await page.locator('#'+id).isEnabled(),true);
  assert.equal(await page.locator('#usd-qr-canvas').isVisible(),false);
  assert.equal(await page.locator('#usd-funding-checkout-link').isVisible(),false);
 }
 assert.deepEqual(errors,[]);console.log((mobile?'Android 390x844':'Desktop 1366x768')+' '+path+' PASS');
 }
 await context.close();
}
}finally{await browser.close();server.close();}
