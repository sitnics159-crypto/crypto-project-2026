import { createUsdLinkIntentService } from './fiat-usd-link-intent.mjs';

export function createUsdLinkNeonService({
    withTransaction,
    connectionId
}) {
    if (typeof withTransaction !== 'function') {
        throw new Error('Database transaction required');
    }

    if (typeof connectionId !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(connectionId)) {
        throw new Error('Server connection ID required');
    }

    const service = createUsdLinkIntentService({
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
