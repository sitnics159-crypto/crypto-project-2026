import { verifyWalletSignature } from './fiat-usd-proof.mjs';

export async function verifyFiatOwnerProof({
    ownerId,
    challenge,
    signature,
    challengeStore,
    loadOwnerKey
}) {
    if (typeof ownerId !== 'string' || !ownerId ||
        typeof challenge !== 'string' ||
        typeof signature !== 'string') {
        return null;
    }

    const record = challengeStore.consume(ownerId, challenge);
    if (!record) return null;

    const publicKey = await loadOwnerKey(ownerId);
    if (!publicKey) return null;

    const valid = await verifyWalletSignature({
        publicKey,
        challenge,
        signature
    });

    if (!valid || record.expiresAt <= Date.now()) {
        return null;
    }

    return Object.freeze({
        ownerId,
        currency: 'USD',
        method: 'ECDSA-P256',
        ownerSignatureVerified: true,
        verifiedAt: new Date().toISOString(),
        providerVerified: false,
        contributesToBalance: false
    });
}
