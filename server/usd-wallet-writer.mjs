import { createUsdWalletIngestion } from './usd-wallet-ingestion.mjs';

// Internal only. The verifier must authenticate the provider and independently
// retrieve settled payment and available-balance evidence for the same account.
// Never accept a verifier, owner ID, or verified fields from an HTTP request.
// Use a separate least-privilege writer; never the existing read-only pool.
export function createUsdWalletWriter({ pool, providerKey, verifyProviderEvent } = {}) {
  const validate = createUsdWalletIngestion({ verifyProviderEvent });
  return async function record(ownerId, rawEvent) {
    if (typeof ownerId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId)) {
      throw new Error('USD_OWNER_REQUIRED');
    }
    if (!pool || typeof pool.connect !== 'function' ||
        typeof providerKey !== 'string' || !/^[a-z][a-z0-9_-]{1,63}$/.test(providerKey)) {
      throw new Error('USD_WRITER_NOT_CONFIGURED');
    }
    const event = await validate(rawEvent);
    const validRef = (value, max) => typeof value === 'string' && value.length <= max &&
      value.length > 0 && value === value.trim() && !/[\u0000-\u001f\u007f]/u.test(value);
    const validTime = value => typeof value === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
      Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value &&
      Date.parse(value) <= Date.now();
    if (event.providerKey !== providerKey ||
        !validRef(event.eventRef, 256) || !validRef(event.externalAccountRef, 256) ||
        !validRef(event.evidenceRef, 512) || !validRef(event.externalTransactionRef, 256) ||
        !['credit', 'debit'].includes(event.direction) || !validTime(event.occurredAt)) {
      throw new Error('USD_EVENT_REJECTED');
    }
    // No arithmetic from payment amounts: only a separately verified, same-account
    // available balance observation may create a balance row.
    const hasBalance = event.availableCents !== undefined || event.observedAt !== undefined;
    if (hasBalance && (event.balanceVerified !== true ||
        !Number.isSafeInteger(event.availableCents) || event.availableCents < 0 ||
        !validTime(event.observedAt) || Date.parse(event.observedAt) < Date.parse(event.occurredAt))) {
      throw new Error('USD_BALANCE_EVIDENCE_REQUIRED');
    }
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const owner = await client.query(
        'SELECT 1 FROM usd_wallet.accounts WHERE user_id=$1 AND provider_key=$2 AND external_account_ref=$3 AND currency=\'USD\'',
        [ownerId, providerKey, event.externalAccountRef]);
      if (owner.rowCount !== 1) throw new Error('USD_ACCOUNT_NOT_AUTHORIZED');
      await client.query(
        'INSERT INTO usd_wallet.payment_events(provider_key,event_ref,external_account_ref,evidence_ref,verified_at) VALUES ($1,$2,$3,$4,now())',
        [providerKey,event.eventRef,event.externalAccountRef,event.evidenceRef]);
      await client.query(
        'INSERT INTO usd_wallet.transactions(provider_key,event_ref,external_account_ref,external_transaction_ref,direction,amount_cents,occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [providerKey,event.eventRef,event.externalAccountRef,event.externalTransactionRef,event.direction,event.amountCents,event.occurredAt]);
      if (hasBalance) await client.query(
        'INSERT INTO usd_wallet.balances(provider_key,event_ref,external_account_ref,observed_at,available_cents) VALUES ($1,$2,$3,$4,$5)',
        [providerKey,event.eventRef,event.externalAccountRef,event.observedAt,event.availableCents]);
      await client.query('COMMIT');
      return Object.freeze({ recorded: true, balanceRecorded: hasBalance });
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      if (err.message === 'USD_ACCOUNT_NOT_AUTHORIZED') throw err;
      if (err.code === '23505') throw new Error('USD_REPLAY_OR_CONFLICT');
      if (err.code === '40001') throw new Error('USD_RETRY_REQUIRED');
      throw new Error('USD_RECORD_FAILED');
    } finally {
      client.release(discard);
    }
  };
}
