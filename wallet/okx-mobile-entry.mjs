// Official OKX Connect, pinned and bundled locally. Request only TRON accounts.
import {OKXUniversalProvider} from '@okxconnect/universal-provider';
import {okxMobileAccount,okxMobileLink} from './tron-signing.mjs';
export async function connectOkxMobile(onLink){
 const provider=await OKXUniversalProvider.init({dappMetaData:{name:'Crypto Project 2026'}});
 const link=uri=>{try{onLink(okxMobileLink(uri));}catch{/* Never expose an untrusted URI. */}};
 provider.on('display_uri',link);
 try{
  const session=await provider.connect({namespaces:{tron:{chains:['tron:mainnet']}},sessionConfig:{openUniversalUrl:false}});
  return okxMobileAccount(session);
 }finally{
  provider.removeListener('display_uri',link);
 }
}
