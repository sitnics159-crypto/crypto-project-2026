// Isolated, non-custodial settlement-wallet metadata. No network I/O,
// credentials, payment instructions, or access to the original wallet.
export const SETTLEMENT_WALLET_ID = 'settlement-wallet-v1';
const assets = Object.freeze([
  Object.freeze({asset:'USD',kind:'fiat',rail:'fiat-usd',decimals:2}),
  Object.freeze({asset:'USDT',kind:'token',rail:'ton-mainnet',decimals:6}),
  Object.freeze({asset:'ETH',kind:'native',rail:'ethereum-mainnet',decimals:18}),
  Object.freeze({asset:'BTC',kind:'native',rail:'bitcoin-mainnet',decimals:8})
]);

export function getSettlementAsset(asset,rail) {
  return assets.find(item=>item.asset===asset && item.rail===rail) ?? null;
}

// An unconfigured wallet must never look funded or publish an unverified
// recipient. A separate verified integration will supply actual balances.
export function createSettlementPreview() {
  return {
    walletId:SETTLEMENT_WALLET_ID,
    mode:'unconfigured',
    paymentsEnabled:false,
    assets:assets.map(item=>({
      ...item,
      connectionStatus:'not_configured',
      balanceAtomic:null,
      recipient:null
    }))
  };
}
