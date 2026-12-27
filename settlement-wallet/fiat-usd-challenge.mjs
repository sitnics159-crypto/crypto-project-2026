import { randomBytes } from 'node:crypto';

export function createFiatChallenge(ownerId) {
    if (typeof ownerId !== 'string' || !ownerId.trim()) {
        throw new Error('Owner required');
    }

    const now = Date.now();

    return Object.freeze({
        challenge: randomBytes(32).toString('base64url'),
        ownerId,
        purpose: 'wallet-owner-confirmation',
        currency: 'USD',
        issuedAt: now,
        expiresAt: now + 300000
    });
}
