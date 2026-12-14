import {OWNER} from './ton-owner-proof.mjs';
// Independent HTTPS provider agreement, not a cryptographic chain proof.
// Candidates require explicit opt-in, active wallet classification and agreement of two providers. Never accept a client-supplied key.
export async function resolveTonOwnerKey(address,{fetcher=fetch,env=process.env,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),allowCandidate=false}={}){
 if(address!==OWNER&&(!allowCandidate||typeof address!=='string'||!/^0:[0-9a-f]{64}$/.test(address)))throw Error('Unexpected owner');
 const diagnostic=(stage,reason)=>{try{console.info(JSON.stringify({event:'ton_proof',stage:'key_resolution',provider:stage,reason}));}catch{}};
 const request=async(provider,url,options={})=>{
  for(let attempt=0;attempt<3;attempt++){
   let r;try{r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)});}catch(error){diagnostic(provider,error?.name==='TimeoutError'?'timeout':'transport_failure');throw error;}
   if(!r.ok){
    if(attempt<2&&(r.status===429||r.status>=500)){await sleep(500*2**attempt);continue;}
    diagnostic(provider,'http_'+r.status);
    throw Error('Provider unavailable: '+provider+' HTTP '+r.status);
   }
   const body=await r.text();if(body.length>262144){diagnostic(provider,'oversized_response');throw Error('Oversized response');}
   try{return JSON.parse(body);}catch(error){diagnostic(provider,'invalid_json');throw error;}
  }
 };
 const tonHeaders=env.TONAPI_API_KEY?{Authorization:'Bearer '+env.TONAPI_API_KEY}:{};
 const tonKey=async()=>{
  try{return await request('TonAPI','https://tonapi.io/v2/accounts/'+encodeURIComponent(address)+'/publickey',{headers:tonHeaders});}
  catch(error){
   if(!['Provider unavailable: TonAPI HTTP 404','Provider unavailable: TonAPI HTTP 400'].includes(error.message))throw error;
   const result=await request('TonAPI getter','https://tonapi.io/v2/blockchain/accounts/'+encodeURIComponent(address)+'/methods/get_public_key',{headers:tonHeaders});
   const item=result?.stack?.[0];
   if(result?.success!==true||result.exit_code!==0||result.stack.length!==1||item?.type!=='num'||typeof item.num!=='string'||! /^0x[0-9a-fA-F]{1,64}$/.test(item.num))throw Error('Invalid TonAPI getter response');
   return {public_key:item.num.slice(2).padStart(64,'0')};
  }
 };
 if(address!==OWNER){
  const account=await request('TonAPI account','https://tonapi.io/v2/accounts/'+encodeURIComponent(address),{headers:tonHeaders});
  if(typeof account?.address!=='string'||account.address.toLowerCase()!==address||account.is_wallet!==true){diagnostic('TonAPI account',account?.is_wallet!==true?'not_wallet':'address_mismatch');throw Error('Unsupported candidate wallet contract');}
  // A provider's account status is advisory; both independent on-chain getters must still return the same nonzero key. Inactive wallets without a callable getter remain rejected.
  if(account.status!=='active')diagnostic('TonAPI account','status_not_active_check_getters');
 }
 const [a,b]=await Promise.all([
  tonKey(),
  request('TON Center','https://toncenter.com/api/v2/runGetMethod',{method:'POST',headers:{'content-type':'application/json',...(env.TONCENTER_API_KEY?{'X-API-Key':env.TONCENTER_API_KEY}:{})},body:JSON.stringify({address,method:'get_public_key',stack:[]})})
 ]);
 const k=a?.public_key, s=b?.result?.stack;
 if(typeof k!=='string'||! /^[0-9a-fA-F]{64}$/.test(k)||b?.ok!==true||b.result.exit_code!==0||!Array.isArray(s)||s.length!==1||!Array.isArray(s[0])||s[0].length!==2||s[0][0]!=='num'||typeof s[0][1]!=='string'||! /^0x[0-9a-fA-F]{1,64}$/.test(s[0][1])){diagnostic('provider_agreement','invalid_key_response');throw Error('Invalid key response');}
 const key=k.toLowerCase(), other=s[0][1].slice(2).toLowerCase().padStart(64,'0');
 if(key!==other||/^0+$/.test(key)){diagnostic('provider_agreement','key_mismatch_or_zero');throw Error('Key mismatch');}
 return Buffer.from(key,'hex');
}
