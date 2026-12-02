import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
const NAME='__Host-crypto_oidc';
const TTL=300;
export function createBrowserBinding(key){
 if(!Buffer.isBuffer(key)||key.length<32)throw new TypeError('Signing key required');
 const secret=Buffer.from(key);
 const sign=s=>createHmac('sha256',secret).update('crypto-oidc-v1:'+s).digest();
 return {
  issue(now=Math.floor(Date.now()/1000)){
   if(!Number.isSafeInteger(now)||now<0)throw new TypeError('Invalid time');
   const binding=randomBytes(32).toString('hex');
   const payload=binding+'.'+(now+TTL);
   return {binding,cookie:NAME+'='+payload+'.'+sign(payload).toString('hex')+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+TTL};
  },
  verify(header,now=Math.floor(Date.now()/1000)){
   if(typeof header!=='string'||header.length>8192||!Number.isSafeInteger(now)||now<0)return null;
   const matches=header.split(';').map(s=>s.trim()).filter(s=>s.startsWith(NAME+'='));
   if(matches.length!==1)return null;
   const m=/^([a-f0-9]{64})\.([0-9]{1,16})\.([a-f0-9]{64})$/.exec(matches[0].slice(NAME.length+1));
   if(!m)return null;
   const expiry=Number(m[2]);
   if(!Number.isSafeInteger(expiry)||expiry<=now||expiry>now+TTL)return null;
   if(!timingSafeEqual(sign(m[1]+'.'+m[2]),Buffer.from(m[3],'hex')))return null;
   return m[1];
  }
 };
}
