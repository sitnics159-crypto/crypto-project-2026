import { verifyWalletSignature } from './fiat-usd-proof.mjs';
import { createUsdLinkIntentService } from './fiat-usd-link-intent.mjs';

export function createUsdLinkNeonService({
    withTransaction,
    connectionId,
    persistenceEnabled = false
}) {
    if (typeof withTransaction !== 'function') {
        throw new Error('Database transaction required');
    }

    if (typeof connectionId !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(connectionId)) {
        throw new Error('Server connection ID required');
    }

    const persistConsent = persistenceEnabled ? async ({ownerId, publicKey, challenge, signature}) =>
        withTransaction(async db => {
            const result = await db.query(
                `INSERT INTO personal_wallet.fiat_usd_link_consents
                 (owner_id, connection_id, challenge, signature)
                 SELECT owner_id, $2, $3, $4
                 FROM personal_wallet.fiat_usd_owner_keys
                 WHERE owner_id = $1 AND verified_at IS NOT NULL
                   AND public_key = $5::jsonb
                 RETURNING challenge`,
                [ownerId, connectionId, challenge, signature, JSON.stringify(publicKey)]
            );
            return result.rows[0]?.challenge === challenge;
        }) : null;

    const service = createUsdLinkIntentService({
        persistConsent,
        loadOwnerKey: ownerId => withTransaction(async db => {
            const result = await db.query(
                `SELECT public_key
                 FROM personal_wallet.fiat_usd_owner_keys
                 WHERE owner_id = $1
                   AND verified_at IS NOT NULL`,
                [ownerId]
            );

            return result.rows[0]?.public_key ?? null;
        })
    });

    return Object.freeze({
        async restore({ownerId}) {
            if (!persistenceEnabled) return 'not_configured';
            const result = await withTransaction(db => db.query(
                `SELECT c.challenge, c.signature, k.public_key
                 FROM personal_wallet.fiat_usd_link_consents c
                 JOIN personal_wallet.fiat_usd_owner_keys k
                   ON k.owner_id = c.owner_id
                 WHERE c.owner_id = $1 AND c.connection_id = $2
                   AND k.verified_at IS NOT NULL
                 ORDER BY c.signed_at DESC LIMIT 1`,
                [ownerId, connectionId]
            ));
            const row = result.rows[0];
            if (!row) return 'awaiting';
            return await verifyWalletSignature({
                publicKey: row.public_key, challenge: row.challenge, signature: row.signature
            }) ? 'saved' : 'unavailable';
        },
        issue({ ownerId, sessionId }) {
            return {
                ...service.issue({
                    ownerId, sessionId, connectionId
                }),
                connectionId
            };
        },

        async confirm({
            ownerId, sessionId, challenge, signature
        }) {
            return service.confirm({
                ownerId, sessionId, connectionId,
                challenge, signature
            });
        }
    });
}
