import UniversalProvider from '@walletconnect/universal-provider';
import QRCode from 'qrcode';
import {connectExternalOwner} from './walletconnect-owner.mjs';
export async function startWalletConnect({canvas,onUri,onPaired}){
 const projectId=document.documentElement.dataset.walletconnectProjectId??'';
 let active=true;
 const renderQr=uri=>{
  if(!active)return;
  // QR encoding occurs entirely in the browser, without a remote QR service.
  const temporary=document.createElement('canvas');
  QRCode.toCanvas(temporary,uri,{width:320,margin:4,errorCorrectionLevel:'M'}).then(()=>{
   if(!active)return;
   canvas.width=temporary.width;canvas.height=temporary.height;
   canvas.getContext('2d').drawImage(temporary,0,0);
   onUri?.();
  }).catch(()=>{if(active)canvas.hidden=true;});
 };
 try{return await connectExternalOwner({UniversalProvider,projectId,renderQr,onPaired:()=>{active=false;onPaired?.();}});}
 finally{active=false;}
}
