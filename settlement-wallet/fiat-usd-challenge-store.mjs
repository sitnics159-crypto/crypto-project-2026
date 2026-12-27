import { createFiatChallenge } from './fiat-usd-challenge.mjs';

export function createFiatChallengeStore() {
    const pending = new Map();

    return Object.freeze({
        issue(ownerId) {
            const now = Date.now();

            for (const [id, row] of pending) {
                if (row.expiresAt <= now) pending.delete(id);
            }

            if (pending.size >= 1000) {
                throw new Error('Challenge capacity exceeded');
            }

            const record = createFiatChallenge(ownerId);
            pending.set(record.challenge, record);
            return record;
        },

        consume(ownerId, challenge) {
            const record = pending.get(challenge);

            if (!record || record.ownerId !== ownerId) {
                return null;
            }

            pending.delete(challenge);

            if (record.expiresAt <= Date.now()) {
                return null;
            }

            return record;
        }
    });
}
