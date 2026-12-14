import {OWNER} from './ton-owner-proof.mjs';
// Independent HTTPS provider agreement, not a cryptographic chain proof.
// Only the configured owner is supported. Never accept a client-supplied key.
export async function resolveTonOwnerKey(address,{fetcher=fetch,env=process.env,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),allowCandidate=false}={}){
 if(address!==OWNER&&(!allowCandidate||typeof address!=='string'||!/^0:[0-9a-f]{64}$/.test(address)))throw Error('Unexpected owner');
 const request=async(provider,url,options={})=>{
  for(let attempt=0;attempt<3;attempt++){
   const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!r.ok){
    if(attempt<2&&(r.status===429||r.status>=500)){await sleep(500*2**attempt);continue;}
    throw Error('Provider unavailable: '+provider+' HTTP '+r.status);
   }
   const body=await r.text();if(body.length>16384)throw Error('Oversized response');
   return JSON.parse(body);
  }
 };
 const tonHeaders=env.TONAPI_API_KEY?{Authorization:'Bearer '+env.TONAPI_API_KEY}:{};
 const tonKey=async()=>{
  try{return await request('TonAPI','https://tonapi.io/v2/accounts/'+encodeURIComponent(address)+'/publickey',{headers:tonHeaders});}
  catch(error){
   if(error.message!=='Provider unavailable: TonAPI HTTP 404')throw error;
   const result=await request('TonAPI getter','https://tonapi.io/v2/blockchain/accounts/'+encodeURIComponent(address)+'/methods/get_public_key',{headers:tonHeaders});
   const item=result?.stack?.[0];
   if(result?.success!==true||result.exit_code!==0||result.stack.length!==1||item?.type!=='num'||typeof item.num!=='string'||! /^0x[0-9a-fA-F]{1,64}$/.test(item.num))throw Error('Invalid TonAPI getter response');
   return {public_key:item.num.slice(2).padStart(64,'0')};
  }
 };
 if(address!==OWNER){
  const account=await request('TonAPI account','https://tonapi.io/v2/accounts/'+encodeURIComponent(address),{headers:tonHeaders});
  if(account?.address!==address||account.status!=='active'||account.is_wallet!==true||!Array.isArray(account.interfaces)||!account.interfaces.some(x=>['wallet_v3','wallet_v4','wallet_v5r1','wallet_v5','wallet_v3r1','wallet_v3r2','wallet_v4r1','wallet_v4r2'].includes(x)))throw Error('Unsupported candidate wallet contract');
 }
 const [a,b]=await Promise.all([
  tonKey(),
  request('TON Center','https://toncenter.com/api/v2/runGetMethod',{method:'POST',headers:{'content-type':'application/json',...(env.TONCENTER_API_KEY?{'X-API-Key':env.TONCENTER_API_KEY}:{})},body:JSON.stringify({address,method:'get_public_key',stack:[]})})
 ]);
 const k=a?.public_key, s=b?.result?.stack;
 if(typeof k!=='string'||! /^[0-9a-fA-F]{64}$/.test(k)||b?.ok!==true||b.result.exit_code!==0||!Array.isArray(s)||s.length!==1||!Array.isArray(s[0])||s[0].length!==2||s[0][0]!=='num'||typeof s[0][1]!=='string'||! /^0x[0-9a-fA-F]{1,64}$/.test(s[0][1]))throw Error('Invalid key response');
 const key=k.toLowerCase(), other=s[0][1].slice(2).toLowerCase().padStart(64,'0');
 if(key!==other||/^0+$/.test(key))throw Error('Key mismatch');
 return Buffer.from(key,'hex');
}
