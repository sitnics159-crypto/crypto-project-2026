// Personal fiat display only. No network requests, credentials or payment actions.
// Provider authorization is not yet available. Never infer a zero balance.
export function createPersonalPayPalView() {
  return Object.freeze({
    provider: 'paypal',
    accountType: 'personal',
    currency: 'USD',
    balanceMinor: null,
    observedAt: null,
    source: null,
    status: 'awaiting_provider_authorization',
    readOnly: true,
    live: false,
    transfersEnabled: false
  });
}
