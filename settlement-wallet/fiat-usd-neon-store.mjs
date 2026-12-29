import { createHash } from 'node:crypto';
import { verifyWalletSignature } from './fiat-usd-proof.mjs';
import { createFiatChallengeStore } from './fiat-usd-challenge-store.mjs';

export function createFiatOwnerService({ withTransaction }) {
    const challenges = createFiatChallengeStore();

    function scope(ownerId, sessionId, mode) {
        if (!ownerId || !sessionId ||
            !['enroll', 'verify'].includes(mode)) {
            throw new Error('Invalid session or mode');
        }

        return JSON.stringify([ownerId, sessionId, mode]);
    }

    return Object.freeze({
        async restore(ownerId) {
            const result = await withTransaction(db => db.query(
                `SELECT 1 FROM personal_wallet.fiat_usd_owner_keys
                 WHERE owner_id = $1 AND verified_at IS NOT NULL`,
                [ownerId]
            ));
            return result.rows.length === 1;
        },
        issue(ownerId, sessionId, mode) {
            const record = challenges.issue(
                scope(ownerId, sessionId, mode)
            );

            return {
                challenge: record.challenge,
                expiresAt: record.expiresAt
            };
        },

        async confirm({ ownerId, sessionId, mode,
                        publicKey, challenge, signature }) {

            const record = challenges.consume(
                scope(ownerId, sessionId, mode), challenge
            );

            if (!record) return null;

            return withTransaction(async db => {
                const saved = await db.query(
                    `SELECT public_key
                     FROM personal_wallet.fiat_usd_owner_keys
                     WHERE owner_id = $1 FOR UPDATE`,
                    [ownerId]
                );

                let key = saved.rows[0]?.public_key;

                if (mode === 'enroll') {
                    if (publicKey?.d !== undefined ||
                        publicKey?.kty !== 'EC' ||
                        publicKey?.crv !== 'P-256' ||
                        !/^[A-Za-z0-9_-]{43}$/.test(publicKey?.x) ||
                        !/^[A-Za-z0-9_-]{43}$/.test(publicKey?.y)) {
                        return null;
                    }

                    // A repeated enrollment can only confirm the exact saved key.
                    // Never replace a registered key with a new browser key.
                    if (key && (key.kty !== 'EC' || key.crv !== 'P-256' ||
                        key.x !== publicKey.x || key.y !== publicKey.y)) return null;
                    if (!key) key = {
                        kty: 'EC', crv: 'P-256',
                        x: publicKey.x, y: publicKey.y
                    };
                }

                if (!key || !await verifyWalletSignature({
                    publicKey: key, challenge, signature
                })) return null;

                if (record.expiresAt <= Date.now()) return null;

                if (mode === 'enroll' && !saved.rows.length) {
                    await db.query(
                        `INSERT INTO personal_wallet.fiat_usd_owner_keys
                         (owner_id, public_key)
                         VALUES ($1, $2::jsonb)`,
                        [ownerId, JSON.stringify(key)]
                    );
                }

                const digest = createHash('sha256')
                    .update(challenge).digest('hex');

                await db.query(
                    `INSERT INTO personal_wallet.fiat_usd_consumed_challenges
                     (challenge_digest, owner_id) VALUES ($1, $2)`,
                    [digest, ownerId]
                );

                await db.query(
                    `UPDATE personal_wallet.fiat_usd_owner_keys
                     SET verified_at = now() WHERE owner_id = $1`,
                    [ownerId]
                );

                return {
                    currency: 'USD',
                    ownerSignatureVerified: true,
                    providerVerified: false,
                    contributesToBalance: false,
                    financialActivation: false
                };
            });
        }
    });
}
