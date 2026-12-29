// Only an explicitly installed, authorized production adapter may create a
// hosted checkout. This module neither collects card data nor credits USD.
export const USD_FUNDING_AMOUNT_MINOR = 1000;
export const isFundingRequestId = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export function createUsdFundingCheckout(adapter, { now = Date.now } = {}) {
  // No generic configurable payment URL or sandbox fallback.
  if (!adapter || adapter.authorization !== 'production' ||
      typeof adapter.createHostedCheckout !== 'function') return null;
  const origin = new URL(adapter.checkoutOrigin);
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/' ||
      origin.username || origin.password) throw Error('Invalid checkout origin');
  return Object.freeze({
    async prepare({ ownerId, requestId, signal }) {
      if (typeof ownerId !== 'string' || !ownerId || ownerId.length > 255 ||
          !isFundingRequestId(requestId)) throw Error('Invalid funding request');
      // The enrolled adapter must enforce idempotency for this owner and
      // request ID and create a hosted checkout WITHOUT charging the card.
      const session = await adapter.createHostedCheckout({
        ownerId, requestId, currency: 'USD', amountMinor: USD_FUNDING_AMOUNT_MINOR, signal
      });
      const expiresAt = Date.parse(session?.expiresAt);
      if (session?.environment !== 'production' || session.ownerId !== ownerId ||
          session.currency !== 'USD' || session.amountMinor !== USD_FUNDING_AMOUNT_MINOR ||
          session.status !== 'awaiting_customer' ||
          !Number.isFinite(expiresAt) || expiresAt <= now() || expiresAt > now() + 86400000 ||
          typeof session.checkoutUrl !== 'string' || session.checkoutUrl.length > 4096) {
        throw Error('Invalid hosted checkout');
      }
      const url = new URL(session.checkoutUrl);
      if (url.origin !== origin.origin || url.protocol !== 'https:' ||
          url.username || url.password || url.hash) throw Error('Invalid hosted checkout URL');
      return {
        status: 'awaiting_customer', currency: 'USD', amountMinor: USD_FUNDING_AMOUNT_MINOR,
        checkoutUrl: url.href, expiresAt: new Date(expiresAt).toISOString(),
        paymentConfirmed: false, fundsCredited: false
      };
    }
  });
}
