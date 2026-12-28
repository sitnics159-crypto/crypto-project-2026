import { createHash, createHmac } from 'node:crypto';

// Isolated preparation only. This reader is not connected to production,
// financial activation, ownership proof or the spendable wallet balance.
const base = 'https://api.kraken.com';
const keyInfo = '/0/private/GetApiKeyInfo';
const balance = '/0/private/Balance';

export function createKrakenUsdReader({ apiKey, apiSecret, fetchImpl = fetch, now = Date.now } = {}) {
    if (typeof apiKey !== 'string' || !apiKey.trim() || /[\r\n]/.test(apiKey) ||
        typeof apiSecret !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(apiSecret)) {
        throw Error('Kraken read-only configuration required');
    }
    const secret = Buffer.from(apiSecret, 'base64');
    if (!secret.length || secret.toString('base64') !== apiSecret) throw Error('Invalid Kraken API secret');
    // Serialise calls for this key instance to maintain increasing nonces.
    let lastNonce = 0;
    let queue = Promise.resolve();
    async function request(path) {
        if (path !== keyInfo && path !== balance) throw Error('Unsupported endpoint');
        const clock = now();
        if (!Number.isSafeInteger(clock) || clock < 1) throw Error('Invalid clock');
        const nonce = Math.max(clock, lastNonce + 1);
        lastNonce = nonce;
        const body = JSON.stringify({nonce});
        const digest = createHash('sha256').update(String(nonce) + body).digest();
        const signature = createHmac('sha512', secret).update(path).update(digest).digest('base64');
        const response = await fetchImpl(base + path, {
            method: 'POST', redirect: 'error', cache: 'no-store',
            signal: AbortSignal.timeout(10000),
            headers: {'Content-Type': 'application/json', 'API-Key': apiKey, 'API-Sign': signature},
            body
        });
        if (response.status !== 200) throw Error('Kraken request failed');
        const data = await response.json();
        if (!data || !Array.isArray(data.error) || data.error.length || !data.result ||
            typeof data.result !== 'object' || Array.isArray(data.result)) throw Error('Invalid Kraken response');
        return data.result;
    }
    async function read() {
        try {
            const info = await request(keyInfo);
            if (!Array.isArray(info.permissions) || info.permissions.length !== 1 ||
                info.permissions[0] !== 'query-funds') throw Error('Unexpected permissions');
            const result = await request(balance);
            // Do not synthesize zero for missing fiat USD, nor use USD stablecoins.
            if (!Object.hasOwn(result, 'ZUSD') || typeof result.ZUSD !== 'string' ||
                !/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,4})?$/.test(result.ZUSD)) {
                throw Error('USD amount missing or invalid');
            }
            return Object.freeze({provider: 'kraken', currency: 'USD', amount: result.ZUSD,
                observed_at: new Date(now()).toISOString(), providerVerified: false,
                contributesToBalance: false});
        } catch {
            throw Error('Kraken USD balance unavailable');
        }
    }
    return Object.freeze({
        readBalance() {
            const next = queue.then(read);
            queue = next.catch(() => {});
            return next;
        }
    });
}
