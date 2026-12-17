import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {TRON_ORIGIN,mobileSignUrl} from './tron-signing.mjs';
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
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('API не обнаружен или не идентифицирован'));
 // A competing Trust Wallet global and announcement must never be called.
 await page.evaluate(()=>{
  window.__tronCalls=[];
  window.tron={tronWeb:false,request:async()=>{window.__tronCalls.push('trust');throw Error('wrong wallet');}};
  window.addEventListener('TIP6963:requestProvider',()=>window.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{provider:window.tron,info:{name:'Trust Wallet'}}})));
 });
 await page.locator('#keeper-tron-connect-address').click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('Другие кошельки не будут открыты'));
 assert.equal(page.url(),initialUrl);
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),[]);
 // Synthetic Keeper announcement: probe must not request accounts, signatures or transactions.
 await page.evaluate(address=>{
  const record=method=>async()=>{window.__tronCalls.push(method);throw Error('probe must not invoke wallet');};
  window.__keeper={request:record('request'),tronWeb:{defaultAddress:{base58:address},trx:{signMessageV2:record('signMessageV2'),sendTransaction:record('sendTransaction')}}};
  window.addEventListener('TIP6963:requestProvider',()=>window.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{provider:window.__keeper,info:{name:'Keeper Wallet'}}})));
 },address);
 await tronButton.click();
 assert.match(await tronStatus.textContent(),/Адрес совпадает; метод подписи TIP-191 обнаружен.*проверка настоящей подписи сервером/);
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),[]);
 await page.evaluate(()=>{window.__keeper.tronWeb.defaultAddress.base58='TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM';});
 await tronButton.click();
 assert.match(await tronStatus.textContent(),/не предоставил выбранный адрес/);
 await page.evaluate(address=>{window.__keeper.tronWeb.defaultAddress.base58=address;delete window.__keeper.tronWeb.trx.signMessageV2;},address);
 await tronButton.click();
 assert.match(await tronStatus.textContent(),/API подписи сообщений TIP-191 недоступен.*Владение не подтверждено/);
 assert.equal(await tronButton.isDisabled(),false);
 assert.equal(page.url(),initialUrl);
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),[]);
 // Mobile-style delayed injection: explicit permission reads address only.
 await page.evaluate(address=>{
  window.__keeper.tronWeb=false;
  window.__keeper.request=async request=>{
   window.__tronCalls.push(request.method);
   setTimeout(()=>{window.__keeper.tronWeb={defaultAddress:{base58:address},trx:{signMessageV2:()=>{throw Error('must not sign');}}};},50);
   return [address];
  };
 },address);
 await tronButton.click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('адрес не предоставлен'));
 await page.locator('#keeper-tron-connect-address').click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('Адрес совпадает;'),null,{timeout:10000});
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
 // Serve the real signing document/modules on the production origin via interception.
 // No actual network, wallet, API or owner account is used.
 const signedMessage='Crypto Project 2026 ownership proof\nOrigin: '+TRON_ORIGIN+'\nNetwork: TRON Mainnet\nAddress: '+address+'\nNonce: '+'ab'.repeat(32)+'\nIssued At: '+Math.floor(Date.now()/1000);
 const signingPage=await browser.newPage({viewport:{width:375,height:812}});
 const signingErrors=[];
 signingPage.on('pageerror',error=>signingErrors.push(error.message));
 await signingPage.route('**/*',async route=>{
  const url=new URL(route.request().url());
  const file=url.pathname.split('/').pop();
  if(url.origin!==TRON_ORIGIN||!['tron-sign.html','tron-sign-page.mjs','tron-signing.mjs','preview.css'].includes(file))return route.abort();
  return route.fulfill({body:await readFile(new URL('./'+file,import.meta.url)),contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript'});
 });
 await signingPage.addInitScript(address=>{
  window.__calls=[];
  window.tron={tronWeb:false,request:()=>{window.__calls.push('trust');throw Error('wrong wallet');}};
  window.__keeper={tronWeb:false,request:async({method})=>{
   window.__calls.push(method);
   window.__keeper.tronWeb={defaultAddress:{base58:address},trx:{signMessageV2:async message=>{window.__calls.push(message);return 'ab'.repeat(65);}}};
   return [address];
  }};
  window.addEventListener('TIP6963:requestProvider',()=>{
   for(const [name,provider] of [['Trust Wallet',window.tron],['Keeper Wallet',window.__keeper]])window.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{info:{name},provider}}));
  });
 },address);
 await signingPage.goto(mobileSignUrl(signedMessage));
 assert.equal(await signingPage.locator('#tron-sign-button').isDisabled(),true);
 await signingPage.locator('#tron-sign-connect').click();
 await signingPage.locator('#tron-sign-button').click();
 assert.equal(await signingPage.locator('#tron-sign-output').inputValue(),'0x'+'ab'.repeat(65));
 assert.deepEqual(await signingPage.evaluate(()=>window.__calls),['eth_requestAccounts',signedMessage]);
 assert.deepEqual(signingErrors,[]);
 await signingPage.close();
 console.log('Wallet browser: synthetic balances, Keeper/Trust isolation and separate signing permission verified.');
}finally{await browser.close();}
