import { createHash } from 'node:crypto';

// Prepared integration only; do not wire to production before official read-only
// permission and account ownership are confirmed. No payment or transfer methods.
const endpoint = 'https://api.volet.com/api/account/balances';

export function createVoletUsdReader({apiName, accountEmail, apiPassword, walletId, fetchImpl=fetch, now=()=>new Date()} = {}) {
    if (![apiName,accountEmail,apiPassword].every(v=>typeof v==='string' && v.length>0 && !/[\r\n]/.test(v)) ||
        !/^USD[0-9]{12}$/.test(walletId || '')) throw Error('Volet read-only configuration required');
    return Object.freeze({
        async readBalance() {
            try {
                const date = now();
                const iso = date.toISOString();
                const utc = iso.slice(0,10).replaceAll('-','') + ':' + iso.slice(11,13);
                const token = createHash('sha256').update(apiPassword + ':' + utc).digest('hex');
                const response = await fetchImpl(endpoint,{
                    method:'GET',redirect:'error',cache:'no-store',
                    signal:AbortSignal.timeout(10000),
                    headers:{'Api-Name':apiName,'Account-Email':accountEmail,'Authentication-Token':token}
                });
                if (response.status !== 200) throw Error('Volet HTTP '+response.status);
                const data = await response.json();
                if (!Array.isArray(data)) throw Error('Invalid response');
                const matches = data.filter(r=>r?.currency==='USD' && r.walletId===walletId);
                if (matches.length!==1) throw Error('USD wallet not found');
                const amount=matches[0].amount;
                if (typeof amount!=='number' || !Number.isFinite(amount) ||
                    amount<0 || amount>=1e12 || Number(amount.toFixed(2))!==amount) throw Error('Invalid USD amount');
                return Object.freeze({provider:'volet',currency:'USD',amount:amount.toFixed(2),
                    observed_at:iso,providerVerified:false,contributesToBalance:false});
            } catch {
                throw Error('Volet USD balance unavailable');
            }
        }
    });
}
