import QRCode from 'qrcode';
export async function renderTonQr(canvas,link){
 const url=new URL(link);
 if(url.origin!=='https://app.tonkeeper.com'||url.pathname!=='/ton-connect'||!url.searchParams.has('r')||!url.searchParams.has('id'))throw Error('Invalid TON QR');
 await QRCode.toCanvas(canvas,url.href,{width:320,margin:4,errorCorrectionLevel:'M'});
}

import {validatedTronQrUrl} from './tron-signing.mjs';
export async function renderTronQr(canvas,link){
 const url=validatedTronQrUrl(link);
 await QRCode.toCanvas(canvas,url,{width:320,margin:4,errorCorrectionLevel:'M'});
}
