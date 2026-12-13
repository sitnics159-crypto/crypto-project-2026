import {test} from 'node:test';
import assert from 'node:assert/strict';
import {USDT_MASTER} from './ton-index-screening.mjs';
import {checkUsdtWalletIdentity} from './ton-usdt-wallet-identity.mjs';
const owner='0:'+'ab'.repeat(32),wallet='0:'+'cd'.repeat(32);
const fixture={wallet_address:{address:wallet},jetton:{address:USDT_MASTER,decimals:6}};
test('USDT wallet identity fails closed',async()=>{
 const check=data=>checkUsdtWalletIdentity(owner,wallet,{fetcher:async url=>{
 assert.equal(url,'https://tonapi.io/v2/accounts/'+encodeURIComponent(owner)+'/jettons/'+encodeURIComponent(USDT_MASTER));
 return new Response(JSON.stringify(data));
 }});
 assert.equal(await check(fixture),true);
 for(const data of [{...fixture,wallet_address:{address:owner}},{...fixture,jetton:{address:owner,decimals:6}},{...fixture,jetton:{address:USDT_MASTER,decimals:9}},{}])assert.equal(await check(data),false);
 assert.equal(await checkUsdtWalletIdentity(owner,wallet,{fetcher:async()=>new Response('',{status:503})}),false);
});
