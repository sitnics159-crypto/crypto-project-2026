import test from 'node:test';
import assert from 'node:assert/strict';
import { personalAccountPath, PERSONAL_ORIGIN, installPersonalWalletAccount } from './personal-wallet-account.mjs';
import { createSepoliaHttpServer } from './sepolia-http.mjs';

test('standalone account allowlist excludes commercial finance and other wallets',()=>{
  assert.equal(personalAccountPath('/account/wallet/personal/tonconnect-manifest.json'),true);
  assert.equal(personalAccountPath('/api/account/wallet/personal-usd'),true);
  assert.equal(personalAccountPath('/api/account/wallet/personal-usd/funding-session'),true);
  assert.equal(personalAccountPath('/account/wallet/usd-qr.mjs'),true);
  assert.equal(personalAccountPath('/account/wallet/usd-qr.mjs/extra'),false);
  assert.equal(personalAccountPath('/api/account/wallet/personal-usd/extra'),false);
  for(const path of ['/account/wallet/personal/btc-pair/','/api/account/wallet/personal-btc-proof/pair-start','/api/account/wallet/personal-btc-proof/pair-exchange','/api/account/wallet/personal-btc-proof/pair-finish'])assert.equal(personalAccountPath(path),true);
  assert.equal(personalAccountPath('/account/wallet/personal/metamask-btc-bundle.mjs'),true);
  assert.equal(personalAccountPath('/account/wallet/personal/metamask-btc-bundle.mjs/extra'),false);
  assert.equal(personalAccountPath('/account/wallet/personal/personal-ton-watch-ui.mjs'),true);
  assert.equal(personalAccountPath('/api/account/wallet/personal-ton-proof/challenge'),true);
  assert.equal(personalAccountPath('/api/account/wallet/personal-ton-proof/verify'),true);
  for(const path of ['/account','/api/auth/sign-in/social','/account/wallet/personal/','/api/account/wallet/personal-preview'])assert.equal(personalAccountPath(path),true);
  for(const path of ['/account/wallet/','/api/account/finance','/api/account/test-checkout','/api/stripe/test/checkout-webhook','/api/auth/sign-in/email'])assert.equal(personalAccountPath(path),false);
});
test('standalone configuration rejects old origin and missing private configuration',async()=>{
  await assert.rejects(installPersonalWalletAccount({PERSONAL_WALLET_ORIGIN:'https://crypto-project-2026.onrender.com'},null,null),/Invalid standalone/);
  await assert.rejects(installPersonalWalletAccount({PERSONAL_WALLET_ORIGIN:PERSONAL_ORIGIN},null,null),/Invalid standalone/);
});
test('standalone HTTP service redirects root and blocks old routes',async t=>{
  const server=createSepoliaHttpServer({personalOnly:true,account:{origin:PERSONAL_ORIGIN,handle:async()=>new Response('ok')}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const root=await fetch(url+'/',{redirect:'manual'});
  assert.equal(root.status,303);assert.equal(root.headers.get('location'),'/account');
  for(const path of ['/account/wallet/','/api/account/finance','/api/stripe/test/checkout-webhook','/tonconnect-manifest.json'])assert.equal((await fetch(url+path)).status,404);
  assert.equal((await fetch(url+'/account')).status,200);
  assert.equal((await fetch(url+'/api/account/wallet/personal-usd')).status,200);
  assert.equal((await fetch(url+'/api/account/wallet/personal-usd/extra')).status,404);
  assert.equal((await fetch(url+'/account/wallet/personal/')).status,200);
  assert.equal((await fetch(url+'/account/wallet/personal/tonconnect-manifest.json')).status,200);
  assert.equal((await fetch(url+'/account/wallet/personal/metamask-btc-bundle.mjs')).status,200);
  assert.equal((await fetch(url+'/api/account/wallet/personal-ton-proof/challenge',{method:'POST',headers:{origin:PERSONAL_ORIGIN,'content-type':'application/json'},body:'{}'})).status,200);
});

import { createPersonalWatchReader } from '../settlement-wallet/personal-public-watch.mjs';
import { renderPersonalWalletPage } from '../settlement-wallet/page.mjs';
test('watch reads only configured valid public address and labels it as unverified',async()=>{
  const address='1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
  let calls=0;
  const read=createPersonalWatchReader({PERSONAL_WALLET_WATCH_BTC:address,PERSONAL_WALLET_WATCH_ETH:'invalid'},{fetcher:async url=>{
    calls++;assert.equal(url,'https://mempool.space/api/address/'+address);
    return Response.json({address,chain_stats:{funded_txo_sum:120000000,spent_txo_sum:100000000}});
  }});
  const result=await read();assert.equal(calls,1);
  assert.equal(result.find(x=>x.asset==='BTC').amount,'0.2');assert.equal(result.find(x=>x.asset==='ETH').status,'unavailable');
  assert.ok(result.every(x=>x.contributesToBalance===false));
  const html=renderPersonalWalletPage(null,false,'',result);
  assert.match(html,/>0\.2<\/strong>/);assert.match(html,/Адрес Bybit · не баланс аккаунта/);assert.ok(!html.includes(address));
});
test('unconfigured watch does not call any provider',async()=>{
 const result=await createPersonalWatchReader({},{fetcher:async()=>{throw Error('unexpected')}})();
 assert.deepEqual(result,[]);
});


import { isEmbeddedMobileAuth, androidChromeIntent } from '../account/browser-auth.mjs';
test('Android MetaMask login opens a fixed external Chrome route, ordinary Chrome permits Google',()=>{
 const chrome='Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/135.0.0.0 Mobile Safari/537.36';
 assert.equal(isEmbeddedMobileAuth(chrome),false);
 assert.equal(isEmbeddedMobileAuth(chrome+' MetaMaskMobile'),true);
 assert.equal(isEmbeddedMobileAuth('Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/135 Mobile Safari/537.36'),true);
 const intent=androidChromeIntent(PERSONAL_ORIGIN,false,chrome+' MetaMaskMobile');
 assert.equal(intent,'intent://cryptos-wallet2027.onrender.com/account#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fcryptos-wallet2027.onrender.com%2Faccount;end');
 assert.equal(androidChromeIntent(PERSONAL_ORIGIN,false,'Windows Chrome'),null);
});
