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
 const tronStatus=page.locator('#tron-owner-status');
 assert.equal(await page.locator('#tron-keeper-address').textContent(),'TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E');
 assert.equal(await page.locator('#keeper-tron-owner-flow').isVisible(),false);
 assert.equal(await page.locator('#open-okx-tron').count(),0);
 assert.equal(await page.locator('#connect-tron').count(),0);
 assert.equal(await page.locator('#keeper-tron-connect-address').count(),0);
 assert.match(await tronStatus.textContent(),/Подключение Keeper временно приостановлено/);
 const initialUrl=page.url();
 await page.evaluate(()=>{
  window.__tronCalls=[];
  Object.defineProperty(window,'tron',{configurable:true,get(){window.__tronCalls.push('provider access');return {request:()=>{throw Error('unexpected request');}};}});
  window.addEventListener('TIP6963:requestProvider',()=>window.__tronCalls.push('provider discovery'));
 });
 assert.equal(await page.locator('#tron-project').isVisible(),false);
 assert.equal(await page.locator('.wallet-subtitle').textContent(),'ETHEREUM / TON / BITCOIN WALLET');
 assert.equal(await page.locator('#load-bitcoin').count(),0); // BTC data is owner-only.
 assert.equal(await tronStatus.isVisible(),false);
 assert.equal(page.url(),initialUrl);
 assert.deepEqual(await page.evaluate(()=>window.__tronCalls),[]);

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
