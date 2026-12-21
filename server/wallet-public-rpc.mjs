import {readBoundedJson} from './bounded-json.mjs';
const defaultAddress='0x61a53b4908a5651e903ca8dc154bc615e821bcf3';
export async function readEthereumRpcBalance(fetcher=fetch,address=defaultAddress){
 if(typeof address!=='string'||!/^0x[0-9a-f]{40}$/.test(address)||/^0x0{40}$/.test(address))throw Error('Invalid Ethereum address');
 async function rpc(method,params){
  const r=await fetcher('https://ethereum-rpc.publicnode.com',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('RPC unavailable');
  const d=await readBoundedJson(r);
  if(d.jsonrpc!=='2.0'||d.id!==1||d.error)throw Error('Invalid RPC response');
  return d.result;
 }
 if(await rpc('eth_chainId',[])!=='0x1')throw Error('Wrong chain');
 const value=await rpc('eth_getBalance',[address,'latest']);
 if(typeof value!=='string'||!/^0x[0-9a-fA-F]{1,64}$/.test(value))throw Error('Invalid balance');
 return {address,wei:BigInt(value).toString()};
}
