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
 const publicPage='https://sitnics159-crypto.github.io/crypto-project-2026/wallet/';
 const openOkx=page.locator('#open-okx-tron');
 assert.equal(await openOkx.getAttribute('href'),'okx://wallet/dapp/url?dappUrl='+encodeURIComponent(publicPage));
 assert.equal(await page.locator('#okx-tron-page-url').inputValue(),publicPage);
 const tronButton=page.locator('#connect-tron');
 const tronStatus=page.locator('#tron-owner-status');
 await page.waitForFunction(()=>!document.querySelector('#connect-tron').disabled);
 // Exercise the new mobile path with a mocked SDK bundle, not a real wallet/session.
 await page.route('**/wallet/okx-mobile-bundle.mjs',route=>route.fulfill({contentType:'application/javascript',body:`export async function connectOkxMobile(onLink){onLink('https://web3.okx.com/ul/connect?topic=synthetic');await new Promise(resolve=>{window.__finishOkxMobile=resolve;});return 'TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM';}`}));
 await tronButton.click();
 const mobileLink=page.locator('#okx-mobile-request');
 await mobileLink.waitFor({state:'visible'});
 assert.equal(await mobileLink.getAttribute('href'),'https://web3.okx.com/ul/connect?topic=synthetic');
 assert.match(await tronStatus.textContent(),/Запрос готов/);
 assert.equal(await tronButton.isDisabled(),true);
 await page.evaluate(()=>window.__finishOkxMobile());
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('OKX вернул указанный адрес'));
 assert.equal(await mobileLink.isVisible(),false);
 await page.waitForFunction(()=>!document.querySelector('#connect-tron').disabled);

 // Only the real injected OKX provider can return the owner-selected address.
 const address='TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM';
 await page.evaluate(address=>{
  window.__okxRequests=[];
  window.okxwallet={tronLink:{request:async req=>{window.__okxRequests.push(req);},tronWeb:{defaultAddress:{base58:address}}}};
 },address);
 await tronButton.click();
 await page.waitForFunction(()=>document.querySelector('#tron-owner-status').textContent.includes('OKX вернул указанный адрес'));
 assert.match(await tronStatus.textContent(),/не цифровая подпись.*Владение не подтверждено/);
 assert.deepEqual(await page.evaluate(()=>window.__okxRequests),[{method:'tron_requestAccounts'}]);
 // The page is already in an injected DApp browser: do not relaunch OKX.
 assert.equal(await openOkx.isVisible(),false);
 assert.equal(await page.locator('#connect-tron-mobile').count(),0);
 await page.evaluate(()=>{window.okxwallet.tronLink.ready=true;});
 await tronButton.click();
 await page.waitForFunction(()=>!document.querySelector('#connect-tron').disabled);
 assert.match(await tronStatus.textContent(),/OKX вернул указанный адрес/);
 assert.deepEqual(await page.evaluate(()=>window.__okxRequests),[{method:'tron_requestAccounts'}]);
 assert.equal(await mobileLink.isVisible(),false);
 // A denied request must not treat a previously injected address as approval.
 await page.evaluate(()=>{window.okxwallet.tronLink.ready=false;window.okxwallet.tronLink.request=async()=>({code:4001});});
 await tronButton.click();
 await page.waitForFunction(()=>!document.querySelector('#connect-tron').disabled);
 assert.match(await tronStatus.textContent(),/отклонено/);
 assert.doesNotMatch(await tronStatus.textContent(),/OKX вернул указанный адрес/);
 assert.equal(await mobileLink.isVisible(),false);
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
