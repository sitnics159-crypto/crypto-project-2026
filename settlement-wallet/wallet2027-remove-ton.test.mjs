import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPersonalWalletPage} from './page.mjs';
import {createSettlementPreview} from './preview.mjs';
import {personalAccountPath} from '../server/personal-wallet-account.mjs';

test('standalone Wallet2027 excludes native TON and Tonkeeper but preserves USDT',()=>{
 const html=renderPersonalWalletPage(null,false,'',[],{verified:false},{hideTon:true});
 assert.doesNotMatch(html,/personal-amount-TON|personal-ton-watch-start|Tonkeeper|tonconnect-ui/);
 for(const token of ['USD','USDT','ETH','BTC'])assert.match(html,new RegExp('personal-amount-'+token+'"'));
 assert.deepEqual(createSettlementPreview(null,{hideTon:true}).assets.map(x=>x.asset),['USD','USDT','ETH','BTC']);
 assert.match(renderPersonalWalletPage(null,false,'',[],{verified:false}),/personal-ton-watch-start/);
 for(const path of ['/account/wallet/personal/personal-ton-watch-ui.mjs','/account/wallet/personal/tonconnect-manifest.json','/api/account/wallet/personal-ton-proof/challenge','/api/account/wallet/personal-ton-proof/verify'])assert.equal(personalAccountPath(path),false);
 assert.equal(personalAccountPath('/account/wallet/personal/'),true);
});
