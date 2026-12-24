// Isolated, non-custodial settlement-wallet metadata. No network I/O,
// credentials, payment instructions, or access to the original wallet.
import { readPersonalFiatSnapshots } from './personal-fiat-snapshots.mjs';
export const SETTLEMENT_WALLET_ID = 'settlement-wallet-v1';
const assets = Object.freeze([
  Object.freeze({asset:'USD',kind:'fiat',rail:'fiat-usd',decimals:2}),
  Object.freeze({asset:'TON',kind:'native',rail:'ton-mainnet',decimals:9}),
  Object.freeze({asset:'USDT',kind:'token',rail:'ton-mainnet',decimals:6}),
  Object.freeze({asset:'ETH',kind:'native',rail:'ethereum-mainnet',decimals:18}),
  Object.freeze({asset:'BTC',kind:'native',rail:'bitcoin-mainnet',decimals:8})
]);

export function getSettlementAsset(asset,rail) {
  return assets.find(item=>item.asset===asset && item.rail===rail) ?? null;
}

// An unconfigured wallet must never look funded or publish an unverified
// recipient. A separate verified integration will supply actual balances.
export function createSettlementPreview(rawSnapshots = null, {hideTon = false} = {}) {
  return {
    walletId:SETTLEMENT_WALLET_ID,
    mode:'unconfigured',
    paymentsEnabled:false,
    fiatExternalSnapshots:readPersonalFiatSnapshots(rawSnapshots).filter(item=>!hideTon||item.provider==='paypal'),
    // An exchange deposit address is an external reference, never a
    // second copy of the same funds or a self-controlled recipient.
    externalReferences:[{
      provider:'bybit',asset:'BTC',rail:'bitcoin-mainnet',
      custody:'external_exchange',connectionStatus:'not_configured',
      address:null,balanceAtomic:null,contributesToBalance:false,
      contributesToRevenue:false,paymentsEnabled:false
    }],
    assets:assets.filter(item=>!hideTon||item.asset!=='TON').map(item=>({
      ...item,
      connectionStatus:'not_configured',
      balanceAtomic:null,
      recipient:null
    }))
  };
}

