import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPersonalWalletPage} from './page.mjs';
import {createSettlementPreview,getSettlementAsset,SETTLEMENT_WALLET_ID} from './preview.mjs';

test('USD fiat, TON and USDT, native ETH and reserve BTC',()=>{
  const preview=createSettlementPreview();
  assert.deepEqual(preview.assets.map(({asset,rail})=>[asset,rail]),[
    ['USD','fiat-usd'],['TON','ton-mainnet'],['USDT','ton-mainnet'],['ETH','ethereum-mainnet'],['BTC','bitcoin-mainnet']
  ]);
  assert.equal(preview.walletId,SETTLEMENT_WALLET_ID);
  assert.equal(getSettlementAsset('USD','fiat-usd').kind,'fiat');
  assert.equal(getSettlementAsset('USDT','ton-mainnet').kind,'token');
  assert.equal(getSettlementAsset('TON','ton-mainnet').kind,'native');
  assert.equal(getSettlementAsset('ETH','ethereum-mainnet').kind,'native');
  assert.equal(getSettlementAsset('ETH','ethereum-mainnet').decimals,18);
  assert.equal(getSettlementAsset('BTC','bitcoin-mainnet').kind,'native');
});
test('other currencies, networks and asset/rail combinations fail closed',()=>{
  for(const [asset,rail] of [
    ['CHF','fiat-chf'],['BTC','bitcoin-testnet'],['BTC','ethereum-mainnet'],['ETH','ton-mainnet'],
    ['USDC','ethereum-mainnet'],['USDT','tron-mainnet'],['USDT','ethereum-mainnet'],
    ['USD','ethereum-mainnet'],['ETH','sepolia']
  ])assert.equal(getSettlementAsset(asset,rail),null);
});
test('unconfigured wallets never report a balance or a payment destination',()=>{
  const preview=createSettlementPreview();
  assert.equal(preview.paymentsEnabled,false);
  assert.equal(preview.mode,'unconfigured');
  for(const asset of preview.assets){
    assert.equal(asset.balanceAtomic,null);
    assert.equal(asset.recipient,null);
    assert.equal(asset.connectionStatus,'not_configured');
  }
});
test('each preview is independent and metadata is immutable',()=>{
  const a=createSettlementPreview();
  a.assets[0].balanceAtomic='999';
  a.assets[0].rail='wrong';
  assert.equal(createSettlementPreview().assets[0].balanceAtomic,null);
  assert.equal(createSettlementPreview().assets[0].rail,'fiat-usd');
  assert.ok(Object.isFrozen(getSettlementAsset('USD','fiat-usd')));
});

test('exchange BTC is separate and excluded from wallet totals and payment instructions',()=>{
 const a=createSettlementPreview();
 assert.deepEqual(a.externalReferences,[{
   provider:'bybit',asset:'BTC',rail:'bitcoin-mainnet',custody:'external_exchange',
   connectionStatus:'not_configured',address:null,balanceAtomic:null,
   contributesToBalance:false,contributesToRevenue:false,paymentsEnabled:false
 }]);
 assert.equal(a.assets.filter(x=>x.asset==='BTC').length,1);
 a.externalReferences[0].address='fixture';
 assert.equal(createSettlementPreview().externalReferences[0].address,null);
 assert.equal(createSettlementPreview().assets.find(x=>x.asset==='BTC').recipient,null);
});

 test('personal page shows independent ETH and TON address controls and read-only amounts',()=>{
 const page=renderPersonalWalletPage(null,true);
 assert.match(page,/Подтверждение криптоадресов/);assert.match(page,/id="personal-proof-address-ETH"/);assert.match(page,/id="personal-proof-address-TON"/);assert.match(page,/id="personal-amount-TON"/);assert.match(page,/id="personal-amount-USDT"/);
 assert.match(page,/Ethereum Mainnet/);assert.doesNotMatch(page,/обёрнутый токен|personal-proof-asset/);
 assert.match(page,/PayPal Personal → maib Visa \/ Mastercard/);
 });

 test('Wallet2027 keeps the verified Tonkeeper signature independent from USDT payment controls',()=>{
 const owner='0:'+'12'.repeat(32);
 const saved=renderPersonalWalletPage(null,false,'',[],{verified:true,persisted:true,address:owner},{hideTon:true});
 assert.match(saved,/Цифровая подпись TON Proof подтверждена и сохранена/);
 assert.match(saved,/id="personal-ton-watch-start"[^>]*>Повторить цифровую подпись TON Proof/);
 assert.match(saved,/id="personal-usdt-payment"[^>]*data-verified="true"/);
 assert.match(saved,/id="personal-usdt-send" type="button" disabled/);
 assert.match(saved,/id="personal-usdt-connect" type="button" disabled>Подключить Tonkeeper для переводов/);
 assert.match(saved,/id="personal-usdt-connection" role="status"/);
 const unsigned=renderPersonalWalletPage(null,false,'',[],{verified:false,persisted:false,address:owner},{hideTon:true});
 assert.doesNotMatch(unsigned,/Цифровая подпись TON Proof подтверждена и сохранена/);
 assert.match(unsigned,/id="personal-usdt-payment"[^>]*data-verified="false"/);
 });
