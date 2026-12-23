// Preparation only: no session initiation, signing, transactions or persistence.
export const bitcoinMainnetChain = 'bip122:000000000019d6689c085ae165831e93';
export function bitcoinTrustPreflight(projectId) {
  return Object.freeze({
    chain: bitcoinMainnetChain,
    wallet: 'trust_wallet',
    transport: 'walletconnect',
    configured: typeof projectId === 'string' && /^[a-f0-9]{32}$/i.test(projectId),
    signatureProtocol: 'bip322',
    ownershipVerified: false,
    transfersEnabled: false,
    status: 'awaiting_integration_test'
  });
}
