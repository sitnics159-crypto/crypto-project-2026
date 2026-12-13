import {readBoundedJson} from '../server/bounded-json.mjs';
import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {checkEthereumEvidence} from './dual-channel-verification.mjs';
// Fixed HTTPS endpoint, no signing or transaction submission.
export async function readVerifiedMainnetReceipt(input,expectedRecipient,{fetcher=fetch}={}){
 try{
  if(normalizeReceipt(input).channel!=='ethereum')return false;
  let id=0;
  async function rpc(method,params){
   const requestId=++id;
   const response=await fetcher('https://ethereum-rpc.publicnode.com',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}),signal:AbortSignal.timeout(8000)});
   if(!response.ok){await response.body?.cancel();throw Error('RPC unavailable');}
   const data=await readBoundedJson(response);
   if(data.id!==requestId||data.jsonrpc!=='2.0'||data.error||!data.result)throw Error('RPC invalid');
   return data.result;
  }
  const chainId=await rpc('eth_chainId',[]);
  if(chainId!=='0x1')return false;
  const transaction=await rpc('eth_getTransactionByHash',[input.reference]);
  const receipt=await rpc('eth_getTransactionReceipt',[input.reference]);
  const finalizedBlock=await rpc('eth_getBlockByNumber',['finalized',false]);
  if(!/^0x[0-9a-f]+$/i.test(receipt.blockNumber??''))return false;
  const canonicalBlock=await rpc('eth_getBlockByNumber',[receipt.blockNumber,false]);
  if(!checkEthereumEvidence(input,{chainId,transaction,receipt,finalizedBlock,canonicalBlock},expectedRecipient))return false;
  if(!/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(canonicalBlock.timestamp??''))return false;
  const paidAtMs=Number(BigInt(canonicalBlock.timestamp)*1000n);
  if(!Number.isSafeInteger(paidAtMs)||paidAtMs<=0||paidAtMs>Date.now())return false;
  return Object.freeze({reference:input.reference.toLowerCase(),recipient:expectedRecipient.toLowerCase(),amount:input.amount,paidAt:new Date(paidAtMs).toISOString()});
 }catch{return false;}
}

export async function verifyMainnetReceipt(input,expectedRecipient,options={}){
 return Boolean(await readVerifiedMainnetReceipt(input,expectedRecipient,options));
}
