import {OWNER} from './ton-owner-proof.mjs';
// Independent HTTPS provider agreement, not a cryptographic chain proof.
// Only the configured owner is supported. Never accept a client-supplied key.
export async function resolveTonOwnerKey(address,{fetcher=fetch}={}){
 if(address!==OWNER)throw Error('Unexpected owner');
 const request=async(url,options={})=>{
  const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('Provider unavailable');
  const body=await r.text();if(body.length>16384)throw Error('Oversized response');
  return JSON.parse(body);
 };
 const [a,b]=await Promise.all([
  request('https://tonapi.io/v2/accounts/'+encodeURIComponent(address)+'/publickey'),
  request('https://toncenter.com/api/v2/runGetMethod',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({address,method:'get_public_key',stack:[]})})
 ]);
 const k=a?.public_key, s=b?.result?.stack;
 if(typeof k!=='string'||! /^[0-9a-fA-F]{64}$/.test(k)||b?.ok!==true||b.result.exit_code!==0||!Array.isArray(s)||s.length!==1||!Array.isArray(s[0])||s[0].length!==2||s[0][0]!=='num'||typeof s[0][1]!=='string'||! /^0x[0-9a-fA-F]{1,64}$/.test(s[0][1]))throw Error('Invalid key response');
 const key=k.toLowerCase(), other=s[0][1].slice(2).toLowerCase().padStart(64,'0');
 if(key!==other||/^0+$/.test(key))throw Error('Key mismatch');
 return Buffer.from(key,'hex');
}
