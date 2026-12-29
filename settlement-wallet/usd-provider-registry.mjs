const providers = Object.freeze(['paypal', 'google_wallet', 'visa', 'mastercard']);

export function createUsdProviderRegistry() {
  return Object.freeze({
    getStatus() {
      return providers.map(provider => Object.freeze({
        provider,
        currency: 'USD',
        status: 'awaiting_provider_access',
        enabled: false,
        providerVerified: false,
        contributesToBalance: false
      }));
    }
  });
}
