import {createUsdReceiptReconciliation} from './usd-receipt-reconciliation.mjs';
// Server-only adapter. Bind ownerId from authenticated account, never request input.
// withTransaction must supply a PostgreSQL client with query(text, values).
export function createPersonalWalletStore({withTransaction,receiptEvidenceReadEnabled=false}) {
  if (typeof withTransaction !== 'function') throw new TypeError('transaction required');
  function owner(id) {
    if (typeof id !== 'string' || !id.trim() || id.length > 256) throw new TypeError('invalid owner');
    return id;
  }
  function address(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 256) throw new TypeError('invalid address');
    return value;
  }
  const evidence = receiptEvidenceReadEnabled===true ? createUsdReceiptReconciliation({withTransaction}) : null;
  return Object.freeze({
    ...(evidence ? {readUsdReceiptEvidence:ownerId=>evidence.readEvidenceSummary(ownerId)} : {}),
    async readUsdSnapshots(ownerId) {
      const id=owner(ownerId);
      const result=await withTransaction(db=>db.query("SELECT DISTINCT ON (provider,currency) provider,currency,amount,observed_at FROM personal_wallet.fiat_snapshots WHERE owner_id=$1 AND currency='USD' AND provider='paypal' ORDER BY provider,currency,observed_at DESC",[id]));
      return result.rows;
    },
    async restore(ownerId) {
      const id = owner(ownerId);
      return withTransaction(async db => {
        const addresses = await db.query('SELECT a.asset,a.address,a.updated_at,p.verified_at FROM personal_wallet.addresses a LEFT JOIN personal_wallet.ownership_proofs p ON p.owner_id=a.owner_id AND p.asset=a.asset AND p.address=a.address WHERE a.owner_id=$1 ORDER BY a.asset',[id]);
        const snapshots = await db.query('SELECT DISTINCT ON (provider,currency) provider,currency,amount,observed_at FROM personal_wallet.fiat_snapshots WHERE owner_id=$1 ORDER BY provider,currency,observed_at DESC',[id]);
        return {addresses:addresses.rows, fiatSnapshots:snapshots.rows};
      });
    },
    // Call exclusively after successful server-side cryptographic verification.
    async saveVerifiedProof(ownerId, {asset,address:raw,challengeDigest}) {
      const id=owner(ownerId), addr=address(raw);
      if (!['ETH','TON','BTC'].includes(asset) || typeof challengeDigest !== 'string' || !/^[0-9a-f]{64}$/.test(challengeDigest)) throw new TypeError('invalid verified proof');
      return withTransaction(async db => {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
        await db.query('INSERT INTO personal_wallet.consumed_challenges(challenge_digest) VALUES ($1)',[challengeDigest]);
        await db.query('DELETE FROM personal_wallet.ownership_proofs WHERE owner_id=$1 AND asset=$2',[id,asset]);
        await db.query('INSERT INTO personal_wallet.addresses(owner_id,asset,address) VALUES ($1,$2,$3) ON CONFLICT(owner_id,asset) DO UPDATE SET address=EXCLUDED.address,updated_at=now()',[id,asset,addr]);
        await db.query('INSERT INTO personal_wallet.ownership_proofs(owner_id,asset,address,challenge_digest) VALUES ($1,$2,$3,$4)',[id,asset,addr,challengeDigest]);
      });
    },
    async saveExternalBtc(ownerId, raw) {
      const id=owner(ownerId), addr=address(raw);
      return withTransaction(db=>db.query("INSERT INTO personal_wallet.addresses(owner_id,asset,address) VALUES ($1,'BTC',$2) ON CONFLICT(owner_id,asset) DO UPDATE SET address=EXCLUDED.address,updated_at=now()",[id,addr]));
    }
  });
}
