import test from 'node:test';
import assert from 'node:assert/strict';
import { personalAccountPath, PERSONAL_ORIGIN, installPersonalWalletAccount } from './personal-wallet-account.mjs';
import { createSepoliaHttpServer } from './sepolia-http.mjs';

test('standalone account allowlist excludes commercial finance and other wallets',()=>{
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
  assert.equal((await fetch(url+'/account/wallet/personal/')).status,200);
});
