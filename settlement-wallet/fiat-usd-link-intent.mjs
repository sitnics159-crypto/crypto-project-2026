import { createFiatChallengeStore } from './fiat-usd-challenge-store.mjs';
import { verifyWalletSignature } from './fiat-usd-proof.mjs';

export function createUsdLinkIntentService({ loadOwnerKey, persistConsent = null }) {
    const store = createFiatChallengeStore();

    function scope(ownerId, sessionId, connectionId) {
        const values = [ownerId, sessionId, connectionId];

        if (!values.every(v =>
            typeof v === 'string' && v.trim() &&
            v.length <= 256
        )) throw new Error('Invalid connection context');

        return JSON.stringify([
            ...values, 'USD', 'read-only'
        ]);
    }

    return Object.freeze({
        issue({ ownerId, sessionId, connectionId }) {
            const record = store.issue(
                scope(ownerId, sessionId, connectionId)
            );
            return {
                challenge: record.challenge,
                expiresAt: record.expiresAt,
                currency: 'USD',
                permission: 'read-only'
            };
        },

        async confirm({
            ownerId, sessionId, connectionId,
            challenge, signature
        }) {
            const record = store.consume(
                scope(ownerId, sessionId, connectionId),
                challenge
            );

            if (!record) return null;

            const publicKey = await loadOwnerKey(ownerId);

            if (!publicKey || !await verifyWalletSignature({
                publicKey, challenge, signature
            })) return null;

            if (record.expiresAt <= Date.now()) return null;

            const persisted = persistConsent ? await persistConsent({
                ownerId, connectionId, publicKey, challenge, signature
            }) : false;
            if (persistConsent && persisted !== true) throw new Error('Consent storage unavailable');

            return Object.freeze({
                persisted,
                currency: 'USD',
                permission: 'read-only',
                ownerConsentVerified: true,
                providerVerified: false,
                financialActivation: false
            });
        }
    });
}
