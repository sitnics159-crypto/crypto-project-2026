import {createHash,timingSafeEqual} from 'node:crypto';
import { createKrakenUsdReader } from './kraken-usd-readonly.mjs';

const flags = Object.freeze({currency:'USD', contributesToBalance:false, contributesToRevenue:false, paymentsEnabled:false});
const pending = provider => ({provider, ...flags, status:'awaiting_provider_access', amount:null, observed_at:null, providerVerified:false});

// Dedicated personal-wallet API. No client-supplied credentials, provider URLs,
// write endpoints, aggregation, ledger credit or proof of account ownership.
export function createPersonalUsdApi({env = process.env, fetchImpl = fetch, now = Date.now} = {}) {
  let reader = null;
  let configurationError = false;
  if (env.PERSONAL_KRAKEN_USD_READONLY === 'true') {
    try {
      reader = createKrakenUsdReader({apiKey:env.PERSONAL_KRAKEN_USD_API_KEY,
        apiSecret:env.PERSONAL_KRAKEN_USD_API_SECRET, fetchImpl, now});
    } catch { configurationError = true; }
  }
  let cached = null;
  let expires = 0;
  let inFlight = null;
  async function readKraken() {
    if (!reader) return {...pending('kraken'), status:configurationError?'configuration_invalid':'awaiting_provider_access'};
    if (cached && now() < expires) return cached;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const row = await reader.readBalance();
        return {...flags, provider:'kraken', status:'authenticated_observation',
          amount:row.amount, observed_at:row.observed_at, providerVerified:false};
      } catch {
        return {...pending('kraken'), status:'unavailable'};
      }
    })().then(row => {
      cached = Object.freeze(row);
      expires = now() + 30000;
      return cached;
    }).finally(() => { inFlight = null; });
    return inFlight;
  }
  return Object.freeze({
    async read() {
      const kraken = await readKraken();
      return {wallet:'CryptoS Wallet2027', currency:'USD', mode:'read_only',
        paymentsEnabled:false, transfersEnabled:false, total:null, providers:[
          {...kraken}, {...pending('volet'), status:'awaiting_scoped_credentials'}
        ]};
    }
  });
}

// Optional machine access, scoped to one independently configured owner subject.
// Only the hash is configured; the 256-bit key never belongs in source or server configuration.
export function createPersonalUsdKeyAuthorizer(env=process.env){
  const digest=env.PERSONAL_USD_API_KEY_SHA256;
  const subject=env.PERSONAL_USD_API_OWNER_SUBJECT;
  if(env.PERSONAL_USD_API_KEY_ENABLED!=='true'||typeof digest!=='string'||! /^[a-f0-9]{64}$/.test(digest)||
    typeof subject!=='string'||!subject.trim()||subject.length>255||subject.trim()!==subject||/[\x00-\x1f\x7f]/.test(subject))return null;
  const expected=Buffer.from(digest,'hex');
  return Object.freeze({authenticate(header){
    if(typeof header!=='string'||!/^Bearer [a-f0-9]{64}$/.test(header))return null;
    const received=createHash('sha256').update(header.slice(7),'utf8').digest();
    return timingSafeEqual(expected,received)?subject:null;
  }});
}
