// Signing-only helpers. Never request a transaction, allowance, or private key.
export const TRON_OWNER='TWkj6SsMfWTaLiitTUEfjK2hjzJEAQfwnS';
export const TRON_ORIGIN='https://crypto-project-2026.onrender.com';
const prefix='Crypto Project 2026 ownership proof\nOrigin: '+TRON_ORIGIN+'\nNetwork: TRON Mainnet\nAddress: '+TRON_OWNER+'\nNonce: ';
export function challengeExpiry(message,now=Math.floor(Date.now()/1000)){
 if(typeof message!=='string'||!message.startsWith(prefix)||message.length>1024)throw Error('Некорректный запрос TRON.');
 const match=/^([0-9a-f]{64})\nIssued At: ([0-9]{1,12})$/.exec(message.slice(prefix.length));
 if(!match)throw Error('Некорректный запрос TRON.');
 const issued=Number(match[2]);
 if(!Number.isSafeInteger(issued)||issued>now+60||now>=issued+300)throw Error('Срок запроса истёк. Создайте новый в личном кабинете.');
 return issued+300;
}
export function mobileSignUrl(message,now){
 challengeExpiry(message,now);
 return TRON_ORIGIN+'/account/wallet/tron-sign.html#'+encodeURIComponent(message);
}
export function tronLinkDeepLink(url){
 return 'tronlinkoutside://pull.activity?param='+encodeURIComponent(JSON.stringify({url,action:'open',protocol:'TronLink',version:'1.0'}));
}
export function readMobileChallenge(hash,now){
 if(typeof hash!=='string'||hash.length>4096||!hash.startsWith('#'))throw Error('Откройте свежий запрос из личного кабинета.');
 const message=decodeURIComponent(hash.slice(1));
 challengeExpiry(message,now);
 return message;
}
export function hasTronSignatureFormat(value){
 return typeof value==='string'&&/^(?:0x)?[0-9a-fA-F]{130}$/.test(value.trim());
}
export function normalizeSignature(value){
 if(typeof value!=='string')throw Error('Некорректная цифровая подпись.');
 const signature=value.trim();
 if(!hasTronSignatureFormat(signature))throw Error('Некорректная цифровая подпись.');
 return signature.startsWith('0x')?signature:'0x'+signature;
}
export async function authorizedTronWeb(root){
 const modern=root.tron?.isTronLink===true?root.tron:null;
 const provider=modern||root.tronLink;
 const current=()=>provider?.tronWeb||root.tronWeb;
 let wallet=current();
 if(!wallet?.ready&&!wallet?.defaultAddress?.base58){
  if(typeof provider?.request!=='function')throw Error('Откройте страницу в DApp-браузере TronLink или совместимом кошельке.');
  try{await provider.request({method:modern?'eth_requestAccounts':'tron_requestAccounts'});}
  catch(error){if(isDeclined(error))throw Error('Подключение TRON отклонено кошельком. Подпись ещё не запрашивалась.');throw error;}
  wallet=current();
 }
 if(wallet?.defaultAddress?.base58!==TRON_OWNER)throw Error('Выберите указанный адрес TRON в кошельке.');
 if(typeof wallet.trx?.signMessageV2!=='function')throw Error('Эта версия кошелька не поддерживает подпись сообщений TIP-191.');
 return wallet;
}
export async function signOwnership(root,message,onPrompt=()=>{}){
 challengeExpiry(message);
 const wallet=await authorizedTronWeb(root);
 challengeExpiry(message);
 onPrompt();
 let raw;
 try{raw=await wallet.trx.signMessageV2(message);}
 catch(error){if(isDeclined(error))throw Error('Кошелёк отклонил запрос подписи сообщения TRON.');throw error;}
 const signature=normalizeSignature(raw);
 if(wallet.defaultAddress?.base58!==TRON_OWNER)throw Error('Адрес кошелька изменился.');
 challengeExpiry(message);
 return signature;
}
// Bybit uses its explicitly injected TRON provider; do not silently fall back to another wallet.
export async function authorizedBybitTron(root){
 const provider=root.bybitWallet?.tronLink;
 if(!provider||typeof provider.request!=='function'||typeof provider.signMessage!=='function')throw Error('Откройте кабинет в Chrome с подключённым расширением Bybit Wallet, поддерживающим TRON.');
 if(provider.tronWeb?.defaultAddress?.base58!==TRON_OWNER)await provider.request({method:'tron_requestAccounts'});
 if(provider.tronWeb?.defaultAddress?.base58!==TRON_OWNER)throw Error('Выберите указанный адрес TRON в Bybit Wallet.');
 return provider;
}
export async function signBybitOwnership(provider,message,onPrompt=()=>{}){
 challengeExpiry(message);
 if(provider?.tronWeb?.defaultAddress?.base58!==TRON_OWNER||typeof provider.signMessage!=='function')throw Error('Выберите указанный адрес TRON в Bybit Wallet.');
 onPrompt();
 const signature=normalizeSignature(await provider.signMessage(message));
 if(provider.tronWeb?.defaultAddress?.base58!==TRON_OWNER)throw Error('Адрес кошелька изменился.');
 challengeExpiry(message);
 // The server still independently recovers the exact TIP-191 message signer.
 return signature;
}
function isDeclined(error){return error?.code===4001||error==='Confirmation declined by user'||error?.message==='Confirmation declined by user';}
export function readableError(error){
 if(error?.code===4001||error==='Confirmation declined by user')return 'Подпись отклонена владельцем.';
 return error instanceof Error?error.message:'Подпись не подтверждена.';
}

// Connection-only OKX path. The new owner-supplied address is not a registry configuration.
export const OKX_TRON_CONNECT_ADDRESS='TY7VsPwAKVVMc7ZyidtAvmG6wU5RsjxDtM';
export async function connectOkxTron(root){
 const provider=root.okxwallet?.tronLink;
 if(typeof provider?.request!=='function')throw Error('OKX Wallet не обнаружен. Откройте публичную страницу в DApp-браузере OKX или браузере с расширением OKX Wallet.');
 try{await provider.request({method:'tron_requestAccounts'});}
 catch(error){if(isDeclined(error))throw Error('Подключение TRON отклонено в OKX Wallet.');throw Error('OKX Wallet не подтвердил подключение.');}
 const address=provider.tronWeb?.defaultAddress?.base58;
 if(address!==OKX_TRON_CONNECT_ADDRESS)throw Error('OKX не предоставил указанный адрес TRON. Выберите его в кошельке и повторите подключение.');
 return address;
}

// Validate only the exact address in an official OKX Connect TRON mainnet session.
export function okxMobileAccount(session){
 const accounts=session?.namespaces?.tron?.accounts;
 if(!Array.isArray(accounts)||!accounts.includes('tron:mainnet:'+OKX_TRON_CONNECT_ADDRESS))
  throw Error('OKX Connect не вернул указанный адрес TRON Mainnet. Проверьте выбранный Web3-кошелёк.');
 return OKX_TRON_CONNECT_ADDRESS;
}
export function okxMobileLink(raw){
 const url=new URL(raw);
 if(!['https://web3.okx.com','https://web3link.okx.com','https://link.okx.com'].includes(url.origin)
  ||url.pathname!=='/ul/connect'||!url.searchParams.get('topic')||url.username||url.password||url.hash)
  throw Error('Небезопасный или неподдерживаемый адрес OKX Connect.');
 return url.href;
}
