import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch();
try {
 const page=await browser.newPage({viewport:{width:375,height:812}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const a='0x'+'a'.repeat(40);
 await page.route('https://crypto-project-2026.onrender.com/api/**',route=>route.fulfill({json:{hash:a,coin_balance:'1000000000000000001'},headers:{'access-control-allow-origin':'*'}}));
 await page.route('https://node.shadownet.etherlink.com/',async route=>{
 const req=route.request();
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST','access-control-allow-headers':'content-type'}});
 const p=req.postDataJSON();
 assert.ok(['eth_chainId','eth_getBalance'].includes(p.method));
 await route.fulfill({json:{jsonrpc:'2.0',id:p.id,result:p.method==='eth_chainId'?'0x1f34f':'0xde0b6b3a7640000'},headers:{'access-control-allow-origin':'*'}});
 });
 await page.goto('http://127.0.0.1:4173/wallet/');
 const tronButton=page.locator('#connect-tron');
 const tronStatus=page.locator('#tron-owner-status');
 const address='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E';
 assert.equal(await page.locator('#tron-keeper-address').textContent(),address);
 assert.equal(await page.locator('#keeper-tron-owner-flow').isVisible(),false);
 assert.equal(await page.locator('#open-okx-tron').count(),0);
 const initialUrl=page.url();
 await page.waitForFunction(()=>!document.querySelector('#connect-tron').disabled);
 await tronButton.click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('API не обнаружен'));
 // Synthetic provider: capability detection must not request accounts, signatures or transactions.
 await page.evaluate(address=>{
  window.__tronCalls=[];
  const record=method=>async()=>{window.__tronCalls.push(method);throw Error('probe must not invoke wallet');};
  window.tronLink={request:record('request'),tronWeb:{defaultAddress:{base58:address},trx:{signMessageV2:record('signMessageV2'),sendTransaction:record('sendTransaction')}}};
 },address);
 await tronButton.click();
 assert.match(await tronStatus.textContent(),/Адрес совпадает; метод подписи TIP-191 обнаружен.*проверка настоящей подписи сервером/);
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),[]);
 await page.evaluate(()=>{window.tronLink.tronWeb.defaultAddress.base58='TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM';});
 await tronButton.click();
 assert.match(await tronStatus.textContent(),/не предоставил выбранный адрес/);
 await page.evaluate(address=>{window.tronLink.tronWeb.defaultAddress.base58=address;delete window.tronLink.tronWeb.trx.signMessageV2;},address);
 await tronButton.click();
 assert.match(await tronStatus.textContent(),/API подписи сообщений TIP-191 недоступен.*Владение не подтверждено/);
 assert.equal(await tronButton.isDisabled(),false);
 assert.equal(page.url(),initialUrl);
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),[]);
 // Mobile-style delayed account injection: explicit permission reads address only.
 await page.evaluate(address=>{
  delete window.tronLink;
  window.tron={isTronLink:true,tronWeb:false,request:async request=>{
   window.__tronCalls.push(request.method);
   setTimeout(()=>{window.tron.tronWeb={defaultAddress:{base58:address},trx:{signMessageV2:()=>{throw Error('must not sign');}}};},50);
   return [address];
  }};
 },address);
 await tronButton.click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('адрес не предоставлен'));
 await page.locator('#keeper-tron-connect-address').click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('Адрес совпадает;'),{timeout:10000});
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),['eth_requestAccounts']);
 assert.equal(page.url(),initialUrl);

 for(const [network,expected] of [['ethereum','1.000000000000000001 ETH — Powered by Blockscout'],['sepolia','1.000000000000000001 ETH (тестовые) — Powered by Blockscout'],['shadownet','1 XTZ (тестовые) — Etherlink public RPC']]){
 await page.locator('#network').selectOption(network);
 await page.locator('#address').fill(a);
 await page.locator('button[type=submit]').click();
 await page.waitForFunction(expected=>document.querySelector('#balance').textContent===expected,expected,{timeout:10000});
 assert.equal(await page.locator('#public-address').textContent(),a);
 await page.locator('#address').fill('');
 assert.equal(await page.locator('#result').isVisible(),false);
 }
 await page.locator('#address').fill('0x'+'a'.repeat(64));
 await page.locator('button[type=submit]').click();
 assert.equal(await page.locator('#result').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('Wallet browser: three synthetic balances and invalid input verified.');
}finally{await browser.close();}
