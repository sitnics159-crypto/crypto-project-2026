import {createHmac,timingSafeEqual} from 'node:crypto';
// Internal sandbox protocol only. Not a Stripe or other provider verifier.
export function verifySandboxWebhook({body,timestamp,signature,key,now=Math.floor(Date.now()/1000)}={}){
 if(!Buffer.isBuffer(body)||body.length===0||body.length>262144||!Buffer.isBuffer(key)||key.length<32)return false;
 if(typeof timestamp!=='string'||!/^\d{10}$/.test(timestamp)||!Number.isSafeInteger(now)||Math.abs(now-Number(timestamp))>300)return false;
 if(typeof signature!=='string'||! /^[a-f0-9]{64}$/.test(signature))return false;
 const expected=createHmac('sha256',key).update('crypto-sandbox-webhook-v1.').update(timestamp).update('.').update(body).digest();
 return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
