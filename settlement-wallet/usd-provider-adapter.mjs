export function createUsdProviderAdapter({ provider, readBalance } = {}) {
  if (!['paypal', 'google_wallet'].includes(provider)) {
    throw new TypeError('Unsupported provider');
  }

  if (typeof readBalance !== 'function') {
    throw new TypeError('Read-only balance reader required');
  }

  return Object.freeze({
    provider,
    mode: 'read-only',

    async getBalance() {
      try {
        const row = await readBalance();

        if (!row || row.currency !== 'USD') {
          throw new Error('Invalid currency');
        }

        if (typeof row.amount !== 'string' ||
            !/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(row.amount)) {
          throw new Error('Invalid amount');
        }

        const observedAt = Date.parse(row.observed_at);

        if (typeof row.observed_at !== 'string' ||
            !Number.isFinite(observedAt) ||
            observedAt > Date.now()) {
          throw new Error('Invalid observation date');
        }

        return Object.freeze({
          provider,
          currency: 'USD',
          amount: row.amount,
          observed_at: new Date(observedAt).toISOString(),
          stale: Date.now() - observedAt > 86400000,
          providerVerified: false,
          contributesToBalance: false
        });
      } catch {
        throw new Error('USD provider balance unavailable');
      }
    }
  });
}
