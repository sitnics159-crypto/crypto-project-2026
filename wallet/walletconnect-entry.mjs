import UniversalProvider from '@walletconnect/universal-provider';
import QRCode from 'qrcode';
import {connectExternalOwner} from './walletconnect-owner.mjs';
import {KEEPER_BTC_CHAIN as btcChain,keeperBitcoinSessionAddress} from './keeper-btc-discovery.mjs';
async function start({canvas,onUri,onPaired,signal,personal=false,connectPersonalOwner=null}){
 const projectId=document.documentElement.dataset.walletconnectProjectId??'';
 let active=true;
 const renderQr=uri=>{
  if(!active||signal?.aborted)return;
  // QR encoding occurs entirely in the browser, without a remote QR service.
  const temporary=document.createElement('canvas');
  QRCode.toCanvas(temporary,uri,{width:320,margin:4,errorCorrectionLevel:'M'}).then(()=>{
   if(!active||signal?.aborted)return;
   canvas.width=temporary.width;canvas.height=temporary.height;
   canvas.getContext('2d').drawImage(temporary,0,0);

  }).catch(()=>{if(active&&!signal?.aborted)canvas.hidden=true;});
 };
 try{return await connectExternalOwner({UniversalProvider,projectId,renderQr,onUri,signal,personal,connectPersonalOwner,onPaired:()=>{active=false;onPaired?.();}});}
 finally{active=false;}
}

export const startWalletConnect=options=>start({...options,personal:false,connectPersonalOwner:null});
export const startPersonalWalletConnect=options=>start({...options,personal:true});

 // BTC ownership message only; no transaction or persistence.
 export async function startBitcoinPreflight({canvas,onUri=()=>{},signal,issueChallenge,verifyProof,onPaired=()=>{},onQrReady=()=>{},onStage=()=>{}}){
  const projectId=document.documentElement.dataset.walletconnectProjectId??'';
  if(!/^[a-f0-9]{32}$/i.test(projectId))throw Error('WalletConnect configuration unavailable');
  signal?.throwIfAborted();
  onStage('инициализация WalletConnect');
  const sdk=await UniversalProvider.init({projectId,customStoragePrefix:'cryptos-wallet-2027-btc',telemetryEnabled:false,metadata:{name:'CryptoS Wallet2027 BTC',description:'Bitcoin ownership message signing only',url:location.origin,icons:[]}});
  let active=true;
  const display=async uri=>{
   if(!active||signal?.aborted||typeof uri!=='string'||!/^wc:[a-f0-9]{64}@2\?[^\s#]+$/i.test(uri))return;
   // Publish the native link immediately; QR rendering is independent.
   onUri(uri);
   try{const temp=document.createElement('canvas');await QRCode.toCanvas(temp,uri,{width:320,margin:4,errorCorrectionLevel:'M'});if(!active||signal?.aborted)return;canvas.width=temp.width;canvas.height=temp.height;canvas.getContext('2d').drawImage(temp,0,0);onQrReady();onStage('QR готов — откройте Keeper');}catch{if(active&&!signal?.aborted)onStage('ошибка формирования QR — используйте Android-ссылку или повторите подключение');}
  };
  const cancel=()=>{active=false;sdk.abortPairingAttempt?.();if(sdk.session)void sdk.disconnect().catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});sdk.on('display_uri',display);
  try{
   if(sdk.session)await sdk.disconnect();
   signal?.throwIfAborted();
   onStage('запрос сессии BIP-122');
   const session=await sdk.connect({namespaces:{bip122:{chains:[btcChain],methods:['signMessage'],events:[]}}});
   signal?.throwIfAborted();
   onStage('проверка возможностей BIP-122');
   const address=keeperBitcoinSessionAddress(session);
   if(typeof issueChallenge!=='function'||typeof verifyProof!=='function')throw Error('BTC proof API unavailable');
   active=false;onPaired();
   onStage('серверный challenge');
   const challenge=await issueChallenge(address);
   signal?.throwIfAborted();
   if(challenge?.address!==address||typeof challenge.message!=='string'||!challenge.message.startsWith('CryptoS Wallet2027 ownership proof ONLY\nNo transaction, approval or transfer\n')||!Number.isFinite(challenge.expiresAt)||challenge.expiresAt<=Date.now())throw Error('Invalid BTC challenge');
   const message=Array.from(new TextEncoder().encode(challenge.message),b=>b.toString(16).padStart(2,'0')).join('');
   // TrustConnect SDK BIP122 interceptor specifies hex message and hex signature.
   onStage('ожидание подписи BIP-322');
   const response=await sdk.request({method:'signMessage',params:{address,message,protocol:'bip322'}},btcChain);
   signal?.throwIfAborted();
   if(response?.address!==address||typeof response.signature!=='string'||!/^(?:[0-9a-fA-F]{2}){1,120}$/.test(response.signature))throw Error('Invalid BTC signature response');
   const signature=btoa(String.fromCharCode(...response.signature.match(/../g).map(b=>parseInt(b,16))));
   onStage('серверная проверка подписи');
   return await verifyProof(address,signature);
  }finally{active=false;signal?.removeEventListener('abort',cancel);sdk.removeListener?.('display_uri',display);if(sdk.session)await sdk.disconnect().catch(()=>{});}
 }
