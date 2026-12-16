import {TRON_OWNER,TRON_ORIGIN,challengeExpiry,normalizeSignature} from './tron-signing.mjs';
export const TRON_CHAIN='tron:0x2b6653dc';
export async function connectTronWalletConnect({UniversalProvider,projectId,issue,verify,onUri=()=>{},onPaired=()=>{},signal}){
 if(!/^[a-f0-9]{32}$/i.test(projectId))throw Error('WalletConnect не настроен.');
 signal?.throwIfAborted();
 const sdk=await UniversalProvider.init({projectId,customStoragePrefix:'tron-owner',metadata:{name:'Crypto Project 2026',description:'TRON ownership proof only',url:TRON_ORIGIN,icons:[]}});
 const display=uri=>{if(!signal?.aborted&&typeof uri==='string'&&uri.startsWith('wc:'))onUri(uri);};
 const cancel=()=>{sdk.abortPairingAttempt?.();if(sdk.session)void sdk.disconnect().catch(()=>{});};
 signal?.addEventListener('abort',cancel,{once:true});
 sdk.on('display_uri',display);
 try{
  signal?.throwIfAborted();
  if(sdk.session)await sdk.disconnect();
  signal?.throwIfAborted();
  const session=await sdk.connect({namespaces:{tron:{chains:[TRON_CHAIN],methods:['tron_signMessage'],events:[]}}});
  signal?.throwIfAborted();
  const ns=session?.namespaces?.tron;
  if(!ns||Object.keys(session.namespaces).length!==1||ns.methods?.length!==1||ns.methods[0]!=='tron_signMessage')throw Error('Кошелёк запросил несовместимые разрешения.');
  if(ns.accounts?.length!==1||ns.accounts[0]!==TRON_CHAIN+':'+TRON_OWNER)throw Error('Адрес кошелька не совпадает с адресом TRON проекта. Биржевой адрес Bybit не подходит для подписи.');
  onPaired();
  const message=await issue();
  signal?.throwIfAborted();
  challengeExpiry(message);
  const result=await sdk.request({method:'tron_signMessage',params:{address:TRON_OWNER,message}},TRON_CHAIN);
  signal?.throwIfAborted();
  const signature=normalizeSignature(result?.signature);
  challengeExpiry(message);
  return await verify(signature);
 }finally{
  signal?.removeEventListener('abort',cancel);
  sdk.removeListener?.('display_uri',display);
  if(sdk.session)await sdk.disconnect().catch(()=>{});
 }
}
