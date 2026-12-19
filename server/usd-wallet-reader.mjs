// Read-only external USD observations. No custody, transfers or revenue booking.
// Caller must supply the authenticated owner identity, never a request parameter.
// Only a separately authorized live-evidence database connection may be injected.
export function createUsdWalletReader(db, { liveEvidence = false } = {}) {
  return async function readUsdWallet(ownerId) {
    if (typeof ownerId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId)) {
      throw new Error('Authenticated owner required');
    }
    if (!liveEvidence) return { currency: 'USD', status: 'unverified', balances: [], transactions: [] };
    const balances = await db.query(`
      SELECT DISTINCT ON (a.provider_key) a.provider_key, b.available_cents::text AS available_cents,
        b.observed_at
      FROM usd_wallet.accounts a
      JOIN usd_wallet.balances b USING (provider_key, external_account_ref)
      WHERE a.user_id = $1 AND a.currency = 'USD'
      ORDER BY a.provider_key, b.observed_at DESC, b.event_ref DESC
    `, [ownerId]);
    const transactions = await db.query(`
      SELECT a.provider_key, t.direction, t.amount_cents::text AS amount_cents, t.occurred_at
      FROM usd_wallet.accounts a
      JOIN usd_wallet.transactions t USING (provider_key, external_account_ref)
      WHERE a.user_id = $1 AND a.currency = 'USD'
      ORDER BY t.occurred_at DESC, t.provider_key, t.event_ref LIMIT 100
    `, [ownerId]);
    return { currency: 'USD', status: balances.rows.length ? 'observed' : 'unverified',
      balances: balances.rows, transactions: transactions.rows };
  };
}
