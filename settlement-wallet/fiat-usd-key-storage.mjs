import { createOwnerKeyPair } from './fiat-usd-browser-proof.mjs';

function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('cryptos-owner-keys', 1);

        request.onupgradeneeded = () => {
            request.result.createObjectStore('keys');
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

export async function registerOrLoadOwnerKeys(ownerId) {
    if (typeof ownerId !== 'string' || !ownerId.trim()) {
        throw new Error('Owner required');
    }

    const candidate = await createOwnerKeyPair();
    const db = await openDatabase();

    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('keys', 'readwrite');
            const store = tx.objectStore('keys');
            const request = store.get(ownerId);
            let keys;

            request.onsuccess = () => {
                keys = request.result;

                if (!keys) {
                    keys = candidate;
                    store.add(keys, ownerId);
                }
            };

            tx.oncomplete = () => resolve(keys);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

export async function loadOwnerKeys(ownerId) {
    if (typeof ownerId !== 'string' || !ownerId.trim()) {
        throw new Error('Owner required');
    }

    const db = await openDatabase();

    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('keys', 'readonly');
            const request = tx.objectStore('keys').get(ownerId);

            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error);
        });
    } finally {
        db.close();
    }
}
