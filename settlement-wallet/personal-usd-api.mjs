import {createHash,timingSafeEqual} from 'node:crypto';

// Personal Wallet2027 uses only its own owner-scoped USD ledger.
// Legacy provider credentials cannot activate a network request or payment.
export function createPersonalUsdApi() {
  return Object.freeze({
    async read() {
      return {wallet:'CryptoS Wallet2027', currency:'USD', mode:'read_only',
        paymentsEnabled:false, transfersEnabled:false, total:null, providers:[]};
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
