import UniversalProvider from '@walletconnect/universal-provider';
import QRCode from 'qrcode';
import {connectExternalOwner} from './walletconnect-owner.mjs';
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

 // BTC capability probe only: no signing request, transaction or persistence.
 const btcChain='bip122:000000000019d6689c085ae165831e93';
 export async function startBitcoinPreflight({canvas,onUri=()=>{},signal}){
  const projectId=document.documentElement.dataset.walletconnectProjectId??'';
  if(!/^[a-f0-9]{32}$/i.test(projectId))throw Error('WalletConnect configuration unavailable');
  signal?.throwIfAborted();
  const sdk=await UniversalProvider.init({projectId,customStoragePrefix:'cryptos-wallet-2027-btc',telemetryEnabled:false,metadata:{name:'CryptoS Wallet2027 BTC',description:'Bitcoin message signing capability check only',url:location.origin,icons:[]}});
  let active=true;
  const display=async uri=>{
   if(!active||signal?.aborted||typeof uri!=='string'||!/^wc:[a-f0-9]{64}@2\?[^\s#]+$/i.test(uri))return;
   try{const temp=document.createElement('canvas');await QRCode.toCanvas(temp,uri,{width:320,margin:4,errorCorrectionLevel:'M'});if(!active||signal?.aborted)return;canvas.width=temp.width;canvas.height=temp.height;canvas.getContext('2d').drawImage(temp,0,0);onUri(uri);}catch{}
  };
  const cancel=()=>{active=false;sdk.abortPairingAttempt?.();if(sdk.session)void sdk.disconnect().catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});sdk.on('display_uri',display);
  try{
   if(sdk.session)await sdk.disconnect();
   signal?.throwIfAborted();
   const session=await sdk.connect({namespaces:{bip122:{chains:[btcChain],methods:['signMessage'],events:[]}}});
   signal?.throwIfAborted();
   const ns=session?.namespaces?.bip122;
   if(!ns||Object.keys(session.namespaces).length!==1||ns.methods?.length!==1||ns.methods[0]!=='signMessage'||!Array.isArray(ns.accounts)||!ns.accounts.length||!ns.accounts.every(a=>typeof a==='string'&&a.startsWith(btcChain+':')))throw Error('Unexpected wallet permissions');
   return {messageSigningAdvertised:true,ownershipVerified:false};
  }finally{active=false;signal?.removeEventListener('abort',cancel);sdk.removeListener?.('display_uri',display);if(sdk.session)await sdk.disconnect().catch(()=>{});}
 }
