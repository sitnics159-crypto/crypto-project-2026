import { readBoundedJson } from './bounded-json.mjs';
// Optional server-only RPC adapter. Never expose endpoint credentials to clients.
const METHODS = new Set(['eth_chainId','eth_blockNumber','eth_getBalance','eth_getTransactionByHash','eth_getTransactionReceipt']);
export function createSepoliaRpc({endpoint, fetchImpl=globalThis.fetch, timeoutMs=10000}={}){
 if(!endpoint)return null;
 const url=new URL(endpoint);
 if(url.protocol!=='https:'||url.hash)throw new Error('Invalid RPC configuration');
 async function call(method,params=[]){
  if(!METHODS.has(method)||!Array.isArray(params))throw new Error('Unsupported RPC request');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const response=await fetchImpl(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:controller.signal});
   if(!response.ok)throw new Error('RPC unavailable');
   const data=await readBoundedJson(response);
   if(data?.jsonrpc!=='2.0'||data.id!==1||data.error||!Object.hasOwn(data,'result'))throw new Error('Invalid RPC response');
   return data.result;
  }catch{throw new Error('Sepolia RPC request failed')}finally{clearTimeout(timer)}
 }
 return Object.freeze({async verifyNetwork(){if(await call('eth_chainId')!=='0xaa36a7')throw new Error('Unexpected RPC network');return true},async read(method,params=[]){if(await call('eth_chainId')!=='0xaa36a7')throw new Error('Unexpected RPC network');return call(method,params)}});
}
