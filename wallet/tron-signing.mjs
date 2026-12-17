// Signing-only helpers. Never request a transaction, allowance, or private key.
export const TRON_OWNER='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E';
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
// First 64 bits of the cryptographically random challenge nonce; only a
// handoff capability, never an authentication token or ownership proof.
export function handoffCode(message,now){
 challengeExpiry(message,now);
 return message.slice(prefix.length,prefix.length+16);
}
export function mobileSignUrl(message,now){
 challengeExpiry(message,now);
 return TRON_ORIGIN+'/account/wallet/tron-sign.html#'+encodeURIComponent(message);
}
export function tronLinkDeepLink(url){
 return 'tronlinkoutside://pull.activity?param='+encodeURIComponent(JSON.stringify({url,action:'open',protocol:'TronLink',version:'1.0'}));
}
// QR and direct link carry the same exact short-lived, first-party challenge.
export function validatedTronQrUrl(link,now){
 if(typeof link!=='string'||link.length>4096)throw Error('Некорректная ссылка QR TRON.');
 const url=new URL(link);
 if(url.origin!==TRON_ORIGIN||url.pathname!=='/account/wallet/tron-sign.html'||url.search||url.username||url.password)throw Error('Некорректная ссылка QR TRON.');
 const message=readMobileChallenge(url.hash,now);
 if(mobileSignUrl(message,now)!==link)throw Error('Некорректная ссылка QR TRON.');
 return link;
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
// Use one provider consistently. Never borrow a global account from a different
// injected wallet while a selected provider is waiting for authorization.
const announcedTronProviders=new WeakMap();
// TIP-6963 discovery is passive: the event does not authorize an account.
export function discoverTronProvider(root){
 if(typeof root?.addEventListener!=='function'||typeof root.dispatchEvent!=='function')return;
 if(!announcedTronProviders.has(root)){
  const providers=new Map();
  announcedTronProviders.set(root,providers);
  root.addEventListener('TIP6963:announceProvider',event=>{
   const provider=event.detail?.provider;
   if(provider&&(typeof provider==='object'||typeof provider==='function')){
    const name=typeof event.detail?.info?.name==='string'?event.detail.info.name.trim().toLowerCase():'';
    const names=providers.get(provider)||new Set();
    if(name)names.add(name);
    providers.set(provider,names);
   }
  });
 }
 root.dispatchEvent(new Event('TIP6963:requestProvider'));
}
function selectedTron(root){
 const modern=root?.tron;
 if(modern && (modern.isTronLink===true || ('tronWeb' in Object(modern) && typeof modern.request==='function')))
  return {provider:modern,current:()=>modern.tronWeb,method:'eth_requestAccounts'};
 const legacy=root?.tronLink;
 if(legacy)return {provider:legacy,current:()=>legacy.tronWeb,method:'tron_requestAccounts'};
 const announced=new Map([...(root&&announcedTronProviders.get(root)||[])].filter(([provider])=>typeof provider.request==='function'&&'tronWeb' in Object(provider)));
 if(announced?.size===1){const [provider]=announced.keys();return {provider,current:()=>provider.tronWeb,method:'eth_requestAccounts'};}
 if(announced?.size>1)return {provider:null,current:()=>null,method:null};
 return {provider:null,current:()=>root?.tronWeb||modern?.tronWeb,method:null};
}
// Keeper-only flow: require a single explicitly identified TIP-6963 provider.
// Names are self-reported discovery hints, not wallet attestation. Unknown or
// conflicting identities are deliberately unavailable; never guess from globals,
// an Ethereum provider, a user agent, or fall back to Trust Wallet/TronLink.
const keeperNames=new Set(['keeper','keeper wallet','tonkeeper','tonkeeper wallet','keeper (prev.tonkeeper)','keeper wallet (ex-tonkeeper)']);
function selectedKeeperTron(root){
 const announced=root&&announcedTronProviders.get(root);
 const candidates=[...(announced||[])].filter(([provider,names])=>
  names.size>0&&[...names].every(name=>keeperNames.has(name))&&
  typeof provider.request==='function'&&'tronWeb' in Object(provider)&&
  provider.isTrust!==true&&provider.isTrustWallet!==true&&
  provider!==root.trustwallet?.tron&&provider!==root.trustwallet?.tronLink);
 if(candidates.length!==1)return {provider:null,current:()=>null,method:null};
 const [provider]=candidates[0];
 return {provider,current:()=>provider.tronWeb,method:'eth_requestAccounts'};
}
const connected=wallet=>Boolean(wallet?.defaultAddress?.base58)&&wallet.ready!==false;
const authorizationPending=new WeakMap();
function requestTronAuthorization(provider,method,timeoutMs){
 let pending=authorizationPending.get(provider);
 if(!pending){
  try{pending=Promise.resolve(provider.request({method}));}catch(error){pending=Promise.reject(error);}
  authorizationPending.set(provider,pending);
  const clear=()=>{if(authorizationPending.get(provider)===pending)authorizationPending.delete(provider);};
  pending.then(clear,clear);
 }
 let timer;
 return Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Кошелёк не ответил. Завершите открытый запрос подключения; повторное нажатие не создаст второй запрос.')),timeoutMs);})]).finally(()=>clearTimeout(timer));
}
export async function authorizedTronWeb(root,{timeoutMs=25000,addressWaitMs=3000,allowAuthorization=true,keeperOnly=false}={}){
 const select=keeperOnly?selectedKeeperTron:selectedTron;
 const selection=select(root);
 const {provider,current,method}=selection;
 let wallet=current();
 if(!connected(wallet)){
  if(keeperOnly||!allowAuthorization)throw Error('Не найден уже разрешённый TRON-адрес. Автоматическое открытие другого кошелька заблокировано.');
  if(typeof provider?.request!=='function'||!method)throw Error('Совместимый TRON API не обнаружен или кошелёк не авторизован. Откройте запрос в DApp-браузере с поддержкой TIP-191.');
  try{
   const result=await requestTronAuthorization(provider,method,timeoutMs);
   if(Number(result?.code)===4001)throw {code:4001};
   if(Number.isFinite(Number(result?.code))&&Number(result.code)!==200)throw Error('Кошелёк не подтвердил подключение TRON ('+result.code+').');
  }catch(error){if(isDeclined(error))throw Error('Подключение TRON отклонено кошельком. Подпись ещё не запрашивалась.');throw error;}
  // Mobile WebViews may inject account data after request resolution.
  const until=Date.now()+addressWaitMs;
  while(!connected(wallet=current())&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,50));
 }
 if(!connected(wallet))throw Error('Кошелёк не предоставил авторизованный адрес TRON. Разрешите подключение сайта и повторите.');
 if(wallet.defaultAddress.base58!==TRON_OWNER)throw Error('Выберите указанный адрес TRON в кошельке. Адрес проекта не изменён.');
 if(typeof wallet.trx?.signMessageV2!=='function')throw Error('Эта версия кошелька не поддерживает подпись сообщений TIP-191.');
 return wallet;
}
export async function signOwnership(root,message,onPrompt=()=>{},options={}){
 challengeExpiry(message);
 const select=options.keeperOnly?selectedKeeperTron:selectedTron;
 const selection=select(root);
 const wallet=await authorizedTronWeb(root,options);
 const sameAccount=()=>{const current=selection.current();return current===wallet&&connected(current)&&current.defaultAddress.base58===TRON_OWNER;};
 challengeExpiry(message);
 if(select(root).provider!==selection.provider||!sameAccount())throw Error('Адрес или провайдер кошелька изменился.');
 onPrompt();
 let raw;
 try{raw=await wallet.trx.signMessageV2(message);}
 catch(error){if(isDeclined(error))throw Error('Кошелёк отклонил запрос подписи сообщения TRON.');throw error;}
 if(select(root).provider!==selection.provider||!sameAccount())throw Error('Адрес или провайдер кошелька изменился.');
 const signature=normalizeSignature(raw);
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
// Reuse an outstanding native request rather than opening a second approval dialog.
const okxPendingRequests=new WeakMap();
const okxCode=value=>Number(value?.code??(typeof value==='number'||typeof value==='string'?value:NaN));
const okxTimeoutMessage='OKX не ответил вовремя. Проверьте незавершённое окно подключения в Web3 Wallet. Повторное нажатие проверит текущий запрос.';
function okxRequest(provider){
 let pending=okxPendingRequests.get(provider);
 if(!pending){
  // Invoke synchronously on the click: Android WebView may require the user gesture.
  try{pending=Promise.resolve(provider.request({method:'tron_requestAccounts'}));}
  catch(error){pending=Promise.reject(error);}
  okxPendingRequests.set(provider,pending);
  const clear=()=>{if(okxPendingRequests.get(provider)===pending)okxPendingRequests.delete(provider);};
  pending.then(clear,clear);
 }
 return pending;
}
export async function connectOkxTron(root,{timeoutMs=25000,pollMs=100,addressWaitMs=3000}={}){
 const provider=root.okxwallet?.tronLink;
 if(typeof provider?.request!=='function')throw Error('OKX Wallet не обнаружен. Откройте публичную страницу в DApp-браузере OKX или браузере с расширением OKX Wallet.');
 const currentAddress=()=>provider.tronWeb?.defaultAddress?.base58;
 const expected=()=>{if(currentAddress()!==OKX_TRON_CONNECT_ADDRESS)throw Error('OKX не предоставил указанный адрес TRON. Выберите его в кошельке и повторите подключение.');return OKX_TRON_CONNECT_ADDRESS;};
 // An already-authorized site does not need to open OKX or repeat authorization.
 if(provider.ready===true&&currentAddress())return expected();
 let timer;
 let result,pendingApproval=false;
 try{
  result=await Promise.race([okxRequest(provider),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(okxTimeoutMessage)),timeoutMs);})]);
 }catch(error){
  if(error?.message===okxTimeoutMessage)throw error;
  if(isDeclined(error)||okxCode(error)===4001)throw Error('Подключение TRON отклонено в OKX Wallet.');
  if(okxCode(error)===4000)pendingApproval=true;
  else throw Error('OKX Wallet не подтвердил подключение. Проверьте Web3 Wallet и разрешения сайта.');
 }finally{clearTimeout(timer);}
 const code=okxCode(result);
 if(code===4001)throw Error('Подключение TRON отклонено в OKX Wallet.');
 if(code===4000)pendingApproval=true;
 else if(Number.isFinite(code)&&code!==200)throw Error('OKX Wallet вернул ошибку подключения ('+code+').');
 // Native account injection can update after the request resolves. A duplicate
 // request (4000) is not an approval: wait for the provider to report ready.
 const deadline=Date.now()+(pendingApproval?timeoutMs:addressWaitMs);
 do{
  if(currentAddress()&&(provider.ready===true||(!pendingApproval&&provider.ready!==false)))return expected();
  if(Date.now()>=deadline)break;
  await new Promise(resolve=>setTimeout(resolve,Math.min(pollMs,Math.max(0,deadline-Date.now()))));
 }while(true);
 if(pendingApproval)throw Error('OKX уже обрабатывает запрос (4000). Завершите его в кошельке, не открывайте второй запрос.');
 throw Error('OKX не вернул готовый адрес TRON. Проверьте выбранный Web3-кошелёк и разрешение сайта.');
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

// Keeper compatibility probe: no request, signing, or transaction. A generic injected
// provider is not proof of wallet branding or ownership; the server verifies TIP-191.
export function keeperTronCapabilities(root){
 const {provider,current}=selectedKeeperTron(root);
 const wallet=current();
 const seen=connected(wallet)?wallet.defaultAddress.base58:null;
 return {detected:Boolean(provider||wallet),addressMatches:seen===TRON_OWNER,canSignMessage:typeof wallet?.trx?.signMessageV2==='function',needsAuthorization:Boolean(provider&&!seen),addressAvailable:Boolean(seen)};
}
export async function waitKeeperTronCapabilities(root,{timeoutMs=1500,pollMs=100}={}){
 discoverTronProvider(root);
 const deadline=Date.now()+timeoutMs;
 let c=keeperTronCapabilities(root);
 while((!c.detected||!c.addressAvailable||!c.canSignMessage)&&Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,pollMs));
  if(!c.detected)discoverTronProvider(root);
  c=keeperTronCapabilities(root);
 }
 return c;
}

// A standard TRON provider is not a verified Keeper provider. Never invoke
// account authorization from the Keeper-labelled flow: another wallet may intercept it.
export function keeperTronAccountState(root){
 const c=keeperTronCapabilities(root);
 return {detected:c.detected,hasAddress:c.addressAvailable,addressMatches:c.addressMatches,canSignMessage:c.canSignMessage,canRequest:false};
}
export async function requestKeeperTronAccounts(root){
 const state=keeperTronAccountState(root);
 if(state.hasAddress)return state;
 throw Error('Автоматическое подключение TRON заблокировано, чтобы не открывать Trust Wallet или другой кошелёк. Официальный API Keeper пока не подтверждён.');
}

 // Passive readiness check; never authorizes or signs. TON/EVM-only injection is
 // not proof of a TRON interface. No registry or financial state is changed.
export function keeperTronReadiness(root){
 const c=keeperTronCapabilities(root);
 if(!c.detected)return root?.tonkeeper?.provider?.isTonkeeper===true?'keeper_without_tron':'tron_provider_unavailable';
 if(!c.addressAvailable)return 'address_unavailable';
 if(!c.addressMatches)return 'address_mismatch';
 if(!c.canSignMessage)return 'tip191_unavailable';
 return 'ready';
}
export function keeperTronReadinessMessage(state){
 return ({
  keeper_without_tron:'Keeper обнаружен, но внешний TRON API недоступен. Требуется совместимость TIP-191.',
  tron_provider_unavailable:'Совместимый TRON-провайдер Keeper не обнаружен в этом браузере.',
  address_unavailable:'TRON-провайдер Keeper обнаружен, но не предоставил разрешённый адрес.',
  address_mismatch:'Keeper предоставил другой TRON-адрес. Адрес проекта не изменён.',
  tip191_unavailable:'Адрес совпадает, но signMessageV2 недоступен в этой версии Keeper.',
  ready:'Адрес совпадает, API signMessageV2 обнаружен. Можно попробовать подписать свежий запрос; владение ещё не подтверждено.'
 })[state]||'Не удалось определить совместимость Keeper.';
}
