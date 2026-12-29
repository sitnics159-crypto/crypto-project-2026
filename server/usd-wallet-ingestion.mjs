export function createUsdWalletIngestion({ verifyProviderEvent } = {}) {
  return async function ingest(rawEvent) {
    if (typeof verifyProviderEvent !== 'function') {
      throw new Error('USD_PROVIDER_NOT_AUTHORIZED');
    }

    const event = await verifyProviderEvent(rawEvent);

    if (
      !event ||
      event.verified !== true ||
      event.environment !== 'live' ||
      event.currency !== 'USD' ||
      event.status !== 'settled' ||
      !Number.isSafeInteger(event.amountCents) ||
      event.amountCents <= 0
    ) {
      throw new Error('USD_EVENT_REJECTED');
    }

    for (const key of [
      'providerKey',
      'eventRef',
      'externalAccountRef',
      'evidenceRef'
    ]) {
      if (
        typeof event[key] !== 'string' ||
        !event[key].trim()
      ) {
        throw new Error('USD_EVIDENCE_REQUIRED');
      }
    }

    return Object.freeze({
      ...event,
      recorded: false
    });
  };
}
