// Adapter for the official TrustConnect Bitcoin useSignMessage mutateAsync hook.
// No transaction methods or private keys are used.
export async function signTrustConnectBtcProof({address, issueChallenge, sign, verifyProof}) {
  if (typeof address !== 'string' || !/^bc1q[ac-hj-np-z02-9]{38}$/.test(address)) throw new Error('Expected Bitcoin mainnet P2WPKH address');
  const challenge = await issueChallenge(address);
  if (!challenge || challenge.address !== address || typeof challenge.message !== 'string' || !challenge.message.startsWith('CryptoS Wallet2027 ownership proof ONLY\nNo transaction, approval or transfer\n') || !Number.isFinite(challenge.expiresAt) || challenge.expiresAt <= Date.now()) throw new Error('Missing server challenge');
  const response = await sign({message: challenge.message, protocol: 'bip322'});
  if (!response || typeof response.signature !== 'string' || !response.signature.length) throw new Error('Missing BIP322 signature');
  // The caller must bind the challenge and address to the authenticated server session.
  // The server must independently validate the signature and consume the challenge.
  return verifyProof({address, challenge, signature: response.signature});
}

const API='/api/account/wallet/personal-proof/';
const get=id=>document.getElementById(id);
const providerOk=p=>p&&typeof p.request==='function';
// Trust Wallet's documented namespace takes precedence over window.ethereum.
export function selectPersonalEthProvider(target){
 if(providerOk(target?.trustwallet?.ethereum))return target.trustwallet.ethereum;
 const p=target?.ethereum;if(!providerOk(p))throw Error('eth_browser_required');
 if(Array.isArray(p.providers)&&p.providers.length>1)throw Error('multiple_providers');
 if(Array.isArray(p.providers)&&p.providers.length===1&&providerOk(p.providers[0]))return p.providers[0];
 return p;
}
export async function requestEthAccount(provider,address){
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!Array.isArray(accounts)||accounts.length!==1||typeof accounts[0]!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(accounts[0]))throw Error('select_single_account');
 if(accounts[0].toLowerCase()!==address.toLowerCase())throw Error('wallet_mismatch');
 const chain=await provider.request({method:'eth_chainId'});
 if(chain!=='0x1')throw Error('wrong_chain');
 return accounts[0];
}
export async function postPersonalProof(path,body,{fetcher=fetch,timeoutMs=45000,signal,api=API}={}){
 // AbortSignal.timeout is missing from some mobile WebViews. Use AbortController.
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 if(signal?.aborted)throw Error('wc_cancelled');
 signal?.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,timeoutMs);
 try{
  let r;
  try{r=await fetcher(api+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify(body),signal:controller.signal});}
  catch{throw Error(signal?.aborted?'wc_cancelled':controller.signal.aborted?'api_timeout':'api_unreachable');}
  if(r.status===401)throw Error('sign_in_required');
  let data;try{data=await r.json();}catch{throw Error('api_invalid_response');}
  if(!r.ok||!data||typeof data!=='object')throw Error(typeof data?.error==='string'?data.error:r.status===403?'proof_failed':'api_invalid_response');
  return data;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
export function proofFailureMessage(error,phase){
 const codes={4001:'Подпись или подключение отменены в кошельке.',4100:'Кошелёк не разрешил доступ. Повторно разрешите подключение нужного адреса.',4200:'В этом браузере кошелёк не поддерживает требуемый метод подписи.',4900:'Кошелёк отключён от сети.',4901:'Кошелёк не подключён к Ethereum Mainnet.','-32002':'В кошельке уже открыт запрос. Завершите его вручную.','-32602':'Кошелёк не принял параметры подписи.'};
 const map={wc_cancelled:'Подключение отменено.',walletconnect_unavailable:'WalletConnect недоступен. Попробуйте встроенный браузер.',invalid_address:'Введите новый публичный адрес.',wallet_mismatch:'Выбран другой ETH-адрес. Переключитесь на новый кошелёк, а не Crypto Project 2026.',select_single_account:'Выберите ровно один ETH-аккаунт в Trust Wallet.',wrong_chain:'Выберите Ethereum Mainnet (Chain ID 1).',multiple_providers:'Найдено несколько провайдеров. Откройте страницу непосредственно в Trust Wallet.',eth_browser_required:'Откройте страницу во встроенном браузере Trust Wallet.',ton_browser_required:'Откройте страницу во встроенном браузере Tonkeeper.',candidate_rejected:'Адрес не прошёл проверку или уже относится к Crypto Project 2026.',registry_unavailable:'Реестр первого кошелька недоступен.',proof_failed:'Цифровая подпись не подтверждена. Начните новую проверку.',sign_in_required:'Сессия владельца истекла. Войдите через Google в обычном браузере.',access_denied:'Доступ запрещён.',api_timeout:'Сервер не ответил вовремя. Повторите проверку.',api_unreachable:'Нет соединения с защищённым API. Проверьте интернет и активную сессию Google.',api_invalid_response:'Сервер вернул неожиданный ответ. Не подтверждайте перевод.'};
 const code=error?.code;const standard=typeof code==='number'||typeof code==='string'?String(code):'';
 const phaseLabel={account:'подключение ETH-аккаунта',challenge:'создание запроса',sign:'подпись в кошельке',verify:'проверка подписи сервером'}[phase]||'подготовка';
 return (Object.prototype.hasOwnProperty.call(map,error?.message)?map[error.message]:Object.prototype.hasOwnProperty.call(codes,standard)?codes[standard]:'Проверка не завершена.')+' Этап: '+phaseLabel+'.';
}
export async function connectPersonalEthereum({provider,address,signal,post=postPersonalProof,onPhase=()=>{},hexMessage=false}){
 const active=()=>{if(signal?.aborted)throw Error('wc_cancelled');};
 active();onPhase('account');
 if(!/^0x[0-9a-fA-F]{40}$/.test(address))throw Error('invalid_address');
 const selected=await requestEthAccount(provider,address);
 active();onPhase('challenge');
 const challenge=await post('challenge',{asset:'ETH',rail:'ethereum-mainnet',address,source:'trust_wallet'},{signal});
 if(typeof challenge.message!=='string'||!challenge.message.startsWith('CryptoS Wallet2027 personal wallet ownership proof ONLY\n'))throw Error('proof_failed');
 active();onPhase('sign');
 const message=hexMessage?'0x'+Array.from(new TextEncoder().encode(challenge.message),b=>b.toString(16).padStart(2,'0')).join(''):challenge.message;
 const signature=await provider.request({method:'personal_sign',params:[message,selected]});
 if(typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))throw Error('proof_failed');
 active();onPhase('verify');
 const result=await post('verify',{asset:'ETH',proof:{address:selected,signature}},{signal});
 active();
 if(result.ownershipVerified!==true||result.financialActivation!==false||typeof result.persisted!=='boolean'||result.asset!=='ETH'||result.address!==address)throw Error('proof_failed');
 return result;
}
function tonBridge(){for(const name of ['tonkeeper','tonkeeperPro']){const b=window[name]?.tonconnect;if(b&&typeof b.connect==='function')return b;}return null;}
if(typeof document!=='undefined')for(const asset of ['ETH','TON']){
 const input=get('personal-proof-address-'+asset),button=get('personal-proof-start-'+asset),status=get('personal-proof-status-'+asset);
 if(!input||!button||!status)continue;
 const isEth=asset==='ETH',assets=isEth?['ETH']:['TON','USDT'];
 const wc=isEth?get('personal-wc-start'):null;
 const saved=()=>status.dataset.proofPersisted==='true';
 const report=text=>{status.textContent=saved()?'Владение подтверждено и сохранено. Переводы отключены. Повторная проверка: '+text:text;};
 const lock=busy=>{button.disabled=busy;input.disabled=busy;if(wc)wc.disabled=busy;};
 function clear(){if(saved())return;for(const a of assets){get('personal-amount-'+a).textContent='—';get('personal-state-'+a).textContent='Не подтверждено';}}
 function present(result){
  for(const a of assets){
   const b=Array.isArray(result.publicBalances)?result.publicBalances.find(item=>item.asset===a):null;
   if(b?.status==='public_indexed'&&b.contributesToBalance===false&&typeof b.amount==='string'&&/^[0-9]+(?:\.[0-9]+)?$/.test(b.amount)){
     get('personal-amount-'+a).textContent=b.amount;get('personal-state-'+a).textContent='Публичный баланс · '+(isEth?'Blockscout':'TON Center');
   }else if(!saved())get('personal-state-'+a).textContent='Баланс недоступен';
   if(result.persisted===true||saved())get('personal-state-'+a).textContent=asset+' Proof · владение подтверждено';
  }
  if(result.persisted===true){status.dataset.proofPersisted='true';status.textContent='Владение подтверждено и сохранено. Переводы отключены.';return;}
  report(result.persisted===true?'Владение подтверждено и сохранено. Переводы отключены.':'Владение подтверждено для текущей проверки. Не сохранено в реестре, переводы отключены.');
 }
 input.addEventListener('input',()=>{status.dataset.proofPersisted='false';clear();report('Подтвердите новый адрес.');});
 button.addEventListener('click',async()=>{
  if(button.disabled)return;lock(true);clear();let phase='prepare';
  try{
   const address=input.value.trim();
   if(!(isEth?/^0x[0-9a-fA-F]{40}$/:/^[A-Za-z0-9_-]{48}$/).test(address))throw Error('invalid_address');
   if(isEth){
    phase='account';const provider=selectPersonalEthProvider(window);
    present(await connectPersonalEthereum({provider,address,onPhase:p=>{phase=p;report('Подтверждайте только подпись, не перевод.');}}));return;
   }
   const bridge=tonBridge();if(!bridge)throw Error('ton_browser_required');
   report('Получаем одноразовый запрос. Подтверждайте только подпись, не перевод.');
   phase='challenge';const challenge=await postPersonalProof('challenge',{asset,rail:'ton-mainnet',address,source:'keeper'});
   if(typeof challenge.payload!=='string'||!/^435032303237544f[0-9a-f]{48}$/.test(challenge.payload))throw Error('proof_failed');
   phase='sign';const event=await bridge.connect(2,{manifestUrl:location.origin+'/account/wallet/personal/personal-tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:challenge.payload}]});
   const items=event?.payload?.items;if(event?.event!=='connect'||!Array.isArray(items))throw Error('proof_failed');
   const a=items.find(i=>i.name==='ton_addr'),p=items.find(i=>i.name==='ton_proof');
   if(a?.network!=='-239'||p?.proof?.payload!==challenge.payload)throw Error('proof_failed');
   phase='verify';const result=await postPersonalProof('verify',{asset,proof:{address:a.address,network:a.network,proof:p.proof}});
   if(result.ownershipVerified!==true||result.financialActivation!==false||typeof result.persisted!=='boolean'||result.asset!==asset||result.address!==address)throw Error('proof_failed');
   present(result);
  }catch(e){report(proofFailureMessage(e,phase));}
  finally{lock(false);}
 });
 if(wc){
  const pairing=get('personal-wc-pairing'),qr=get('personal-wc-qr'),open=get('personal-wc-open'),cancel=get('personal-wc-cancel');
  let current=null;
  function wipe(){pairing.hidden=true;qr.hidden=true;qr.getContext('2d')?.clearRect(0,0,qr.width,qr.height);open.hidden=true;open.removeAttribute('href');}
  function stop(attempt,message){if(current!==attempt)return;current=null;clearTimeout(attempt.timer);attempt.controller.abort();wipe();cancel.hidden=true;lock(false);if(message)report(message);}
  cancel.addEventListener('click',()=>{if(current)stop(current,'WalletConnect отменён.');});
  wc.addEventListener('click',async()=>{
   if(current||button.disabled)return;
   const address=input.value.trim();if(!/^0x[0-9a-fA-F]{40}$/.test(address)){report(proofFailureMessage(Error('invalid_address'),'prepare'));return;}
   const attempt={controller:new AbortController(),timer:null};current=attempt;lock(true);clear();cancel.hidden=false;
   attempt.timer=setTimeout(()=>stop(attempt,'Время ожидания WalletConnect истекло. Начните снова.'),120000);
   let phase='account';
   try{
    report('Подготовка WalletConnect…');
    const {startPersonalWalletConnect}=await import('/account/wallet/walletconnect-bundle.mjs');
    if(current!==attempt)return;
    if(typeof startPersonalWalletConnect!=='function')throw Error('walletconnect_unavailable');
    const result=await startPersonalWalletConnect({
     canvas:qr,signal:attempt.controller.signal,
     onUri:uri=>{if(current!==attempt||typeof uri!=='string'||!/^wc:[a-f0-9]{64}@2\?[^\s#]+$/i.test(uri))return;pairing.hidden=false;qr.hidden=false;open.href='https://link.trustwallet.com/wc?uri='+encodeURIComponent(uri);open.hidden=false;report('Подключите Trust Wallet по QR или ссылке. Разрешена только подпись.');},
     onPaired:()=>{if(current===attempt){wipe();report('Подтвердите одноразовую цифровую подпись в Trust Wallet.');}},
     connectPersonalOwner:({provider,signal})=>connectPersonalEthereum({provider,address,signal,hexMessage:true,onPhase:p=>{phase=p;}}),
    });
    if(current===attempt){present(result);stop(attempt);}
   }catch(e){if(current===attempt)stop(attempt,proofFailureMessage(e,phase));}
   finally{if(current===attempt)stop(attempt);}
  });
 }
}

export async function restorePersonalAddresses({fetcher=fetch,lookup=get}={}){
 const response=await fetcher('/api/account/wallet/personal-preview',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'}});
 if(!response.ok)throw Error('restore_unavailable');
 const data=await response.json();
 for(const row of data.savedWallet?.addresses??[]){
  if(!['ETH','TON'].includes(row.asset)||typeof row.address!=='string')continue;
  const input=lookup('personal-proof-address-'+row.asset),status=lookup('personal-proof-status-'+row.asset);
  if(!input||!status||input.value||input.disabled)continue;
  input.value=row.address;
  status.dataset.proofPersisted=String(row.verified_at!=null&&Number.isFinite(new Date(row.verified_at).getTime()));
  status.textContent=status.dataset.proofPersisted==='true'?'Владение подтверждено и сохранено. Переводы отключены.':'Адрес сохранён. Владение не подтверждено.';
 }
}
if(typeof document!=='undefined')restorePersonalAddresses().catch(()=>{});

// Only fixed diagnostic labels; never persist addresses, pairing URIs or signatures.
export function btcDiagnostic(stage,outcome){
 const stages=['инициализация','инициализация WalletConnect','запрос сессии BIP-122','ожидание сессии — QR или ссылка на телефоне','QR готов — откройте Keeper','ошибка формирования QR — используйте Android-ссылку или повторите подключение','проверка возможностей BIP-122','сессия согласована','серверный challenge','ожидание подписи BIP-322','серверная проверка подписи'];
 const outcomes=['pending','failed','timeout','cancelled'];
 if(!stages.includes(stage)||!outcomes.includes(outcome))return null;
 return {stage,outcome};
}
export function readBtcDiagnostic(storage){
 try{const d=JSON.parse(storage.getItem('wallet2027-btc-diagnostic-v1'));return btcDiagnostic(d?.stage,d?.outcome);}catch{return null;}
}
export function saveBtcDiagnostic(storage,stage,outcome){
 try{const d=btcDiagnostic(stage,outcome);if(d)storage.setItem('wallet2027-btc-diagnostic-v1',JSON.stringify(d));}catch{}
}

export function inspectBitcoinInterfaces(target,registered=[]){
 const safe=fn=>{try{return !!fn();}catch{return false;}};
 return {
 trustEth:safe(()=>typeof target.trustwallet?.ethereum?.request==='function'),
 trustBitcoin:safe(()=>target.trustwallet?.bitcoin),
 trustBtc:safe(()=>target.trustwallet?.btc),
 globalBitcoin:safe(()=>target.bitcoin),
 standardTrust:safe(()=>registered.some(w=>/trust\s*wallet/i.test(w.name))),
 standardBitcoin:safe(()=>registered.some(w=>/trust\s*wallet/i.test(w.name)&&w.chains?.includes('bitcoin:mainnet'))),
 standardSign:safe(()=>registered.some(w=>/trust\s*wallet/i.test(w.name)&&w.chains?.includes('bitcoin:mainnet')&&typeof w.features?.['bitcoin:signMessage']?.signMessage==='function'))
 };
}
export function discoverBitcoinTrustWallet(target=window){
 const wallets=new Set(),registered=new Set();
 const api={register(wallet){if(!wallet||typeof wallet.name!=='string')return;registered.add(wallet);if(/^trust(?:\s*wallet)?$/i.test(wallet.name)&&Array.isArray(wallet.chains)&&wallet.chains.includes('bitcoin:mainnet'))wallets.add(wallet);}};
 const listener=e=>{if(typeof e.detail==='function')e.detail(api);};
 target.addEventListener('wallet-standard:register-wallet',listener);
 target.dispatchEvent(new CustomEvent('wallet-standard:app-ready',{detail:api}));
 return {wallets,registered,refresh:()=>target.dispatchEvent(new CustomEvent('wallet-standard:app-ready',{detail:api})),close:()=>target.removeEventListener('wallet-standard:register-wallet',listener)};
}
// Trust Wallet native BitcoinProvider API; server remains the authority for BIP-322.
export function adaptNativeTrustBitcoin(target){
 const provider=target?.trustwallet?.bitcoin;
 if(typeof provider?.requestAccounts!=='function'||typeof provider?.signMessage!=='function')return null;
 return {name:'Trust Wallet',chains:['bitcoin:mainnet'],features:{
  'bitcoin:connect':{async connect(){const normalize=items=>Array.isArray(items)?items.map(item=>typeof item==='string'?{address:item}:item).filter(item=>typeof item?.address==='string'):[]; const accounts=normalize(await (typeof provider.connect==="function"?provider.connect():provider.requestAccounts()));return {accounts};}},
  'bitcoin:signMessage':{async signMessage({account,message,protocol}){
   if(protocol!=='bip322')throw Error('unsupported');
   const result=await provider.signMessage({address:account.address,message:message instanceof Uint8Array?message:new TextEncoder().encode(message)});
   const signature=result?.signature;
   // Native API does not expose a protocol selector. Reject non-witness signatures.
   if(!(signature instanceof Uint8Array)||signature.length<9||signature[0]!==2)throw Error('native_bip322_unavailable');
   return [{signature}];
  }}
 }};
}
// UniSat's documented API explicitly selects BIP-322 simple; the server
// still verifies the exact configured address and one-time challenge.
export function adaptUniSatBitcoin(target){
 const p=target?.unisat;
 if(!['requestAccounts','getAccounts','getChain','signMessage'].every(k=>typeof p?.[k]==='function'))return null;
 const mainnet=async()=>{const chain=await p.getChain();if(chain?.enum!=='BITCOIN_MAINNET'||chain.network!=='livenet')throw Error('unsupported');};
 const valid=a=>typeof a==='string'&&/^bc1q[ac-hj-np-z02-9]{38}$/.test(a);
 const same=async address=>{await mainnet();const a=await p.getAccounts();if(!Array.isArray(a)||a.length!==1||a[0]!==address)throw Error('address_mismatch');};
 return {name:'UniSat',chains:['bitcoin:mainnet'],features:{
  'bitcoin:connect':{async connect(){const a=await p.requestAccounts();await mainnet();if(!Array.isArray(a)||a.length!==1||!valid(a[0]))throw Error('unsupported');await same(a[0]);return {accounts:[{address:a[0]}]};}},
  'bitcoin:signMessage':{async signMessage({account,message,protocol}){
   if(protocol!=='bip322'||!valid(account?.address)||!(message instanceof Uint8Array)||message.length<1||message.length>4096)throw Error('unsupported');
   await same(account.address);
   const msg=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(message);
   const sig=await p.signMessage(msg,'bip322-simple');
   await same(account.address);
   if(typeof sig!=='string'||sig.length<12||sig.length>160||!/^[A-Za-z0-9+/]+={0,2}$/.test(sig))throw Error('signature_invalid');
   let raw;try{raw=atob(sig);}catch{throw Error('signature_invalid');}
   if(btoa(raw)!==sig||raw.length<9||raw.length>120||raw.charCodeAt(0)!==2)throw Error('signature_invalid');
   return [{signature:Uint8Array.from(raw,c=>c.charCodeAt(0))}];
  }}
 }};
}
// MetaMask's documented Bitcoin Wallet Standard flow. Branding is only a
// routing hint; the server independently checks address, session and witness.
export function isMetaMaskBitcoinWallet(wallet){
 return /^(MetaMask|MetaMask Bitcoin)$/i.test(wallet?.name||'')&&
  wallet.chains?.includes('bitcoin:mainnet')&&
  typeof wallet.features?.['bitcoin:connect']?.connect==='function'&&
  typeof wallet.features?.['bitcoin:signMessage']?.signMessage==='function';
}
export function discoverMetaMaskBitcoin(target=window){
 const wallets=new Set();
 const api={register(...items){for(const wallet of items)if(isMetaMaskBitcoinWallet(wallet))wallets.add(wallet);}};
 const listener=event=>{if(typeof event.detail==='function')event.detail(api);};
 target.addEventListener('wallet-standard:register-wallet',listener);
 const refresh=()=>target.dispatchEvent(new CustomEvent('wallet-standard:app-ready',{detail:api}));
 refresh();
 return {count:()=>wallets.size,select:()=>wallets.size===1?adaptMetaMaskBitcoin([...wallets][0]):null,refresh,close:()=>target.removeEventListener('wallet-standard:register-wallet',listener)};
}
// Keep the registration listener active from page initialization. Wallets
// may announce themselves before the user clicks, or inject asynchronously.
export async function waitForMetaMaskBitcoin(discovery,signal,{timeoutMs=4000,intervalMs=250}={}){
 const deadline=Date.now()+timeoutMs;
 while(true){
  signal.throwIfAborted();
  discovery.refresh();
  const wallet=discovery.select();
  if(wallet)return wallet;
  const remaining=deadline-Date.now();
  if(remaining<=0)return null;
  await new Promise((resolve,reject)=>{
   const finish=()=>{signal.removeEventListener('abort',abort);resolve();};
   const timer=setTimeout(finish,Math.min(intervalMs,remaining));
   const abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(signal.reason);};
   signal.addEventListener('abort',abort,{once:true});
   if(signal.aborted)abort();
  });
 }
}
export function adaptMetaMaskBitcoin(wallet,{rawMessage=false}={}){
 if(!isMetaMaskBitcoinWallet(wallet))return null;
 const connect=wallet.features['bitcoin:connect'],sign=wallet.features['bitcoin:signMessage'];
 const valid=a=>typeof a==='string'&&/^bc1q[ac-hj-np-z02-9]{38}$/.test(a);
 let accounts=[];
 return {name:'MetaMask',chains:['bitcoin:mainnet'],features:{
  'bitcoin:connect':{async connect(){
   const result=await connect.connect({purposes:['payment']});
   accounts=Array.isArray(result?.accounts)?result.accounts.filter(a=>valid(a?.address)&&(!a.chains||a.chains.includes('bitcoin:mainnet'))):[];
   if(!accounts.length)throw Error('unsupported');
   return {accounts};
  }},
  'bitcoin:signMessage':{async signMessage({account,message,protocol}){
   if(protocol!=='bip322'||!accounts.includes(account)||!(message instanceof Uint8Array)||message.length<1||message.length>4096)throw Error('unsupported');
   const msg=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(message);
   // MetaMask Bitcoin Wallet Standard documents a UTF-8 string message.
   const result=await sign.signMessage({account,message:rawMessage?message:msg});
   if(Array.isArray(result)&&result.length!==1)throw Error('signature_invalid');
   const data=Array.isArray(result)?result[0]:result;
   if(data?.address!==undefined&&data.address!==account.address)throw Error('address_mismatch');
   let bytes=data?.signature;
   if(typeof bytes==='string'){
    const encoded=bytes.startsWith('smp')?bytes.slice(3):bytes;
    if(encoded.length>160||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('signature_invalid');
    let raw;try{raw=atob(encoded);}catch{throw Error('signature_invalid');}
    if(btoa(raw)!==encoded)throw Error('signature_invalid');
    bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
   }
   if(!(bytes instanceof Uint8Array)||bytes.length<9||bytes.length>120||bytes[0]!==2)throw Error('signature_invalid');
   return [{signature:bytes}];
  }}
 }};
}
// A provider promise can outlive its popup or fail to settle after cancel.
// Never forward a late result to the proof endpoint after abort.
export function awaitBtcProviderOperation(operation,signal){
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(signal.reason);
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(()=>{signal.throwIfAborted();return operation();}).then(resolve,reject)
   .finally(()=>signal.removeEventListener('abort',abort));
 });
}
export function btcProviderError(error,phase){
 const code=Number(error?.code??error?.cause?.code??error?.data?.originalError?.code);
 if(code===4001)return Error(phase==='sign'?'extension_sign_rejected':'extension_rejected');
 if(code===-32002)return Error('extension_pending');
 if(code===4100)return Error('extension_unauthorized');
 if(error?.name==='TransportTimeoutError')return Error('extension_timeout');
 if(['signature_invalid','address_mismatch','unsupported','native_bip322_unavailable'].includes(error?.message))return Error(error.message);
 return Error(phase==='sign'?'extension_sign_failed':'extension_connect_failed');
}
export async function connectDesktopBitcoin({wallet,address,issueChallenge,verifyProof,signal,onStage=()=>{}}){
 const connect=wallet?.features?.['bitcoin:connect'],sign=wallet?.features?.['bitcoin:signMessage'];
 if(typeof connect?.connect!=='function'||typeof sign?.signMessage!=='function')throw Error('unsupported');
 signal.throwIfAborted();
 onStage('подключение расширения');
 let result;
 try { result=await awaitBtcProviderOperation(()=>connect.connect({purposes:['payment']}),signal); }
 catch(error) {signal.throwIfAborted();throw btcProviderError(error,'connect');}
 signal.throwIfAborted();
 const account=result?.accounts?.map(a=>typeof a==='string'?{address:a}:a).find(a=>a?.address===address);
 if(!account)throw Error('address_mismatch');
 onStage('серверный challenge');
 return signTrustConnectBtcProof({
 address,
 issueChallenge:async address=>{const challenge=await issueChallenge(address);signal.throwIfAborted();return challenge;},
 sign:async ({message,protocol})=>{
  onStage('ожидание подписи BIP-322');
  let signed;
  try{signed=await awaitBtcProviderOperation(()=>sign.signMessage({account,message:message instanceof Uint8Array?message:new TextEncoder().encode(message),protocol}),signal);}
  catch(error){signal.throwIfAborted();throw btcProviderError(error,'sign');}
  signal.throwIfAborted();
  const bytes=signed?.[0]?.signature;
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>120)throw Error('signature_invalid');
  return {signature:btoa(String.fromCharCode(...bytes))};
 },
 verifyProof:({address,signature})=>{signal.throwIfAborted();onStage('серверная проверка подписи');return verifyProof(address,signature);}
 });
}
// Android's installed Keeper package handles wc: and keeper: (wallet/main).
// Keep pairing secrets out of HTTPS fallback URLs, storage and logs.
const KEEPER_HOME='https://github.com/tonkeeper/tonkeeper-web/pull/746';
export function metaMaskMobileLaunchHref(userAgent=''){
 return /Android|iPhone|iPad|MetaMaskMobile/i.test(userAgent)&&!/MetaMaskMobile/i.test(userAgent)
  ?'https://link.metamask.io/dapp/cryptos-wallet2027.onrender.com/account/wallet/personal/':null;
}

export function keeperLaunchHref(userAgent=''){
 if(!/Android/i.test(userAgent))return KEEPER_HOME;
 return 'intent://wallet#Intent;scheme=keeper;package=com.ton_keeper;S.browser_fallback_url='+encodeURIComponent(KEEPER_HOME)+';end';
}
export function keeperAndroidPairingHref(uri,userAgent=''){
 if(!/Android/i.test(userAgent)||typeof uri!=='string'||!/^wc:[a-f0-9]{64}@2\?[^\s#]+$/i.test(uri))return null;
 // Direct user-click intent, restricted to Keeper; no web fallback carries the pairing.
 return 'intent:'+uri.slice(3)+'#Intent;scheme=wc;package=com.ton_keeper;end';
}
export function setKeeperBtcPairingLink(anchor,uri,userAgent){
 const href=keeperAndroidPairingHref(uri,userAgent);
 if(!href){anchor.hidden=true;anchor.removeAttribute('href');return false;}
 anchor.setAttribute('href',href);anchor.hidden=false;return true;
}
export function btcMobileFailure(error,stage){
 const code=Number(error?.code??error?.data?.originalError?.code);
 if([5100,5101,5102,5103,4200,-32601].includes(code)||['Unexpected wallet permissions','Keeper wallet required'].includes(error?.message))return 'Keeper не согласовал Bitcoin Mainnet / BIP-322. Новая подпись не подтверждена.';
 if(code===4001||code===5000||code===5001||code===5002||code===5003)return 'Запрос отклонён в кошельке. Новая подпись не подтверждена.';
 if(error?.message==='sign_in_required')return 'Сессия Google истекла. Войдите в личный кабинет снова.';
 if(error?.message==='Unsupported Bitcoin address'||error?.message==='address_mismatch')return 'BTC-адрес кошелька не совпадает с настроенным адресом или не поддерживается.';
 if(error?.message==='Invalid BTC signature response'||error?.message==='BTC proof failed')return 'Действительная подпись BIP-322 не подтверждена и не сохранена.';
 return 'BTC: failed. Этап: '+stage+'. Новая подпись не подтверждена.';
}

const btcControls=Object.freeze({
 'personal-btc-mobile-start':'QR / Android',
 'personal-btc-start':'Keeper',
 'personal-btc-unisat-start':'UniSat',
 'personal-btc-metamask-start':'MetaMask',
});
export function setBtcControlsBusy(root,busy){
 for(const id of Object.keys(btcControls)){
  const button=root.getElementById(id);if(button)button.disabled=busy;
 }
}
export function reportBtcAttempt(root,id,message){
 const status=root.getElementById(id);
 if(status){status.textContent=message;status.hidden=!message;}
}
// Only the server-rendered persisted markers or the successful server verify
// response may switch the UI to verified. Browser/provider errors cannot
// overwrite an already-persisted proof.
const btcProofRevision=new WeakMap();
export function showPersistedBtcProof(root,verifiedResponse){
 const desktop=root.getElementById('personal-btc-status');
 const mobile=root.getElementById('personal-btc-mobile-status');
 if(!desktop||!mobile)return false;
 const restored=desktop.dataset.btcPersisted==='true'&&mobile.dataset.btcPersisted==='true';
 const confirmed=verifiedResponse?.asset==='BTC'&&verifiedResponse.ownershipVerified===true&&verifiedResponse.persisted===true&&verifiedResponse.financialActivation===false&&verifiedResponse.paymentsEnabled===false;
 if(!restored&&!confirmed)return false;
 if(confirmed)btcProofRevision.set(root,(btcProofRevision.get(root)||0)+1);
 for(const status of [desktop,mobile]){
  status.dataset.btcPersisted='true';
  status.textContent='Владение BTC подтверждено. Подтверждение сохранено. Переводы — отдельно через MetaMask.';
 }
 const summary=root.getElementById('personal-state-BTC');
 if(summary)summary.textContent='BTC Proof · владение подтверждено';
 const note=root.getElementById('personal-btc-proof-note');
 if(note)note.textContent='BTC Proof сохранён. Повторная подпись на другом устройстве не требуется, но доступна по вашему желанию.';
 for(const [id,label] of Object.entries(btcControls)){
  const button=root.getElementById(id);if(button)button.textContent='Повторить BTC Proof через '+label;
 }
 return true;
}
if(typeof document!=='undefined')showPersistedBtcProof(document);

 // Read-only synchronization of an already authenticated owner's record.
 // Never ask any wallet to sign, connect, import keys or approve a payment.
 export async function readSyncedBtcProof(address,{fetcher=fetch,signal}={}){
  if(!/^bc1q[ac-hj-np-z02-9]{38}$/.test(address||''))throw Error('invalid_address');
  const response=await fetcher('/api/account/wallet/personal-preview',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'},signal});
  if(response.status===401||response.status===403)throw Error('sign_in_required');
  if(!response.ok)throw Error('sync_unavailable');
  const data=await response.json();
  if(!Array.isArray(data?.savedWallet?.addresses))throw Error('sync_unavailable');
  const row=data.savedWallet.addresses.find(x=>x?.asset==='BTC'&&x.address===address&&x.verified_at!=null&&typeof x.verified_at==='string'&&Number.isFinite(Date.parse(x.verified_at)));
  return row?{asset:'BTC',ownershipVerified:true,persisted:true,financialActivation:false,paymentsEnabled:false,verifiedAt:new Date(row.verified_at).toISOString()}:null;
 }
 export async function syncSavedBtcProof(root,{fetcher=fetch,signal}={}){
  const input=root.getElementById('personal-proof-address-BTC');
  const info=root.getElementById('personal-btc-sync-status');
  if(!input||!info)return false;
  const revision=btcProofRevision.get(root)||0;
  try{
   const proof=await readSyncedBtcProof(input.value,{fetcher,signal});
   if(signal?.aborted || revision!==(btcProofRevision.get(root)||0))return false;
   if(!proof){
    for(const id of ['personal-btc-status','personal-btc-mobile-status']){
     const item=root.getElementById(id);if(item){item.dataset.btcPersisted='false';item.textContent='Владение BTC не подтверждено общей записью. Переводы отключены.';}
    }
    const summary=root.getElementById('personal-state-BTC');if(summary)summary.textContent='BTC · владение не подтверждено';
    const note=root.getElementById('personal-btc-proof-note');if(note)note.textContent='Для настроенного BTC-адреса нет сохранённого подтверждения.';
    for(const [id,label] of Object.entries(btcControls)){const button=root.getElementById(id);if(button)button.textContent='Подключить BTC через '+label;}
    info.textContent='Синхронизация завершена: в Neon нет подтверждения этого BTC-адреса.';return false;
   }
   if(!showPersistedBtcProof(root,proof))throw Error('sync_unavailable');
   info.textContent='BTC синхронизирован через Neon · ПК и телефон · подпись сохранена '+new Date(proof.verifiedAt).toLocaleString('ru-RU',{timeZone:'Europe/Chisinau'})+' (Кишинёв). Повторная подпись не требуется.';
   return true;
  }catch(error){
   if(!signal?.aborted)info.textContent=error?.message==='sign_in_required'?'Для синхронизации войдите через тот же аккаунт Google в обычном браузере.':'Синхронизация временно недоступна. Показан последний известный статус.';
   return false;
  }
 }
 if(typeof document!=='undefined'){
  const button=get('personal-btc-sync'),info=get('personal-btc-sync-status');
  if(button&&info){
   let running=null;
   const refresh=async(force=false)=>{
    if(running||(!force&&document.visibilityState==='hidden'))return;
    const ctrl=new AbortController();running=ctrl;button.disabled=true;
    const timer=setTimeout(()=>ctrl.abort(),12000);
    try{await syncSavedBtcProof(document,{signal:ctrl.signal});if(ctrl.signal.aborted)info.textContent='Синхронизация временно недоступна. Показан последний известный статус.';}
    finally{clearTimeout(timer);running=null;button.disabled=false;}
   };
   button.addEventListener('click',()=>refresh(true));
   document.addEventListener('visibilitychange',()=>refresh());
   window.addEventListener('focus',()=>refresh());
   window.addEventListener('pageshow',()=>refresh());
   // Only query while visible, and never overlap in-flight requests.
   setInterval(()=>refresh(),45000);
   void refresh();
  }
 }


if(typeof document!=='undefined'){
 const start=get('personal-btc-start'),cancel=get('personal-btc-cancel'),status=get('personal-btc-status'),input=get('personal-proof-address-BTC');
 if(start&&cancel&&status&&input){
  let current=null, extensionPending=false, recoveryPending=false;
  const qrStart=get('personal-btc-mobile-start'),uniStart=get('personal-btc-unisat-start'),metaStart=get('personal-btc-metamask-start');
  const metaDiscovery=metaStart?discoverMetaMaskBitcoin(window):null;
  const mobileMetaHref=metaMaskMobileLaunchHref(navigator.userAgent);
  if(metaStart&&mobileMetaHref){
   const link=document.createElement('a');link.href=mobileMetaHref;link.rel='noreferrer';
   link.textContent='Открыть CryptoS Wallet2027 в MetaMask Mobile';
   const line=document.createElement('p');line.append(link);metaStart.insertAdjacentElement('afterend',line);
  }
  if(metaDiscovery)window.addEventListener('pagehide',event=>{if(!event.persisted)metaDiscovery.close();});
  const launch=get('personal-btc-keeper-launch');
  const attempt=message=>reportBtcAttempt(document,'personal-btc-attempt',message);
  if(launch){launch.setAttribute('href',keeperLaunchHref(navigator.userAgent));launch.textContent=/Android/i.test(navigator.userAgent)?'Открыть Keeper на Android':'Статус поддержки BTC в Keeper (GitHub)';}
  cancel.addEventListener('click',()=>{const active=current;if(active)active.abort();else if(recoveryPending){recoveryPending=false;cancel.hidden=true;attempt('BTC: локальное ожидание отменено. Если запрос остался в Keeper, закройте его в расширении Chrome перед повтором.');}});
  const connectSelected=async(provider='keeper')=>{
   if(current||start.disabled)return;
   recoveryPending=false;
   if(extensionPending){attempt('BTC: предыдущий запрос ещё открыт в Bitcoin-расширении. Закройте его в расширении и повторите подключение.');return;}
   const controller=new AbortController();current=controller;setBtcControlsBusy(document,true);cancel.hidden=false;
   let stage=provider==='metamask'?'MetaMask Bitcoin':provider==='unisat'?'UniSat Bitcoin':'Keeper Bitcoin';
   const report=value=>{if(current!==controller||controller.signal.aborted)return;stage=value;attempt('BTC: '+value+(provider==='metamask'&&value==='ожидание подписи BIP-322'?(/Android|iPhone|iPad|MetaMaskMobile/i.test(navigator.userAgent)?'. Подтвердите только сообщение в MetaMask Mobile.':'. Нажмите значок MetaMask в панели Chrome, если окно исчезло. Подпишите только сообщение.'):''));};
   const stop=()=>{if(current!==controller)return;current=null;setBtcControlsBusy(document,false);cancel.hidden=!recoveryPending;};
   const timer=setTimeout(()=>controller.abort(),120000);
   controller.signal.addEventListener('abort',()=>{if(current===controller){attempt('BTC: ожидание отменено. Если запрос открыт в Bitcoin-расширении, закройте его в расширении. Этап: '+stage);stop();}},{once:true});
   let metaSdk=null;
   try{
    report(stage);
    let wallet;
    if(provider==='metamask'){
     report('обнаружение MetaMask Bitcoin API');
     wallet=await waitForMetaMaskBitcoin(metaDiscovery,controller.signal);
     if(!wallet){
      if(metaDiscovery.count()>1)throw Error('metamask_ambiguous');
      report('инициализация официального MetaMask Bitcoin API');
      const {openMetaMaskBitcoin}=await import('/account/wallet/personal/metamask-btc-bundle.mjs').catch(()=>{throw Error('metamask_sdk_unavailable');});
      controller.signal.throwIfAborted();
      metaSdk=await openMetaMaskBitcoin({signal:controller.signal});
      controller.signal.throwIfAborted();
      if(metaSdk)wallet=adaptMetaMaskBitcoin(metaSdk.wallet,{rawMessage:true});
     }
     if(!wallet)throw Error('metamask_not_detected');
    }else if(provider==='unisat'){
     wallet=adaptUniSatBitcoin(window);
     if(!wallet)throw Error('unisat_not_detected');
    }else{
     const keeperModule=await import('/account/wallet/personal/keeper-btc-discovery.mjs');
     controller.signal.throwIfAborted();
     const keeper=keeperModule.discoverKeeperBitcoin(window);
     try{await new Promise(resolve=>setTimeout(resolve,800));controller.signal.throwIfAborted();wallet=keeper.select();}finally{keeper.close();}
     if(!wallet&&/Android/i.test(navigator.userAgent)&&qrStart){
      stop();attempt('На Android продолжите подключение Keeper через QR / Android.');
      qrStart.click();qrStart.scrollIntoView?.({block:'center'});return;
     }
     if(!wallet)throw Error('not_detected');
    }
    extensionPending=true;
    const result=await connectDesktopBitcoin({wallet,address:input.value,signal:controller.signal,onStage:report,issueChallenge:address=>postPersonalProof('challenge',{address},{signal:controller.signal,api:'/api/account/wallet/personal-btc-proof/'}),verifyProof:(address,signature)=>postPersonalProof('verify',{address,signature},{signal:controller.signal,api:'/api/account/wallet/personal-btc-proof/'})});
    if(controller.signal.aborted)return;
    if(result?.asset!=='BTC'||result.ownershipVerified!==true||result.persisted!==true||result.financialActivation!==false||result.paymentsEnabled!==false)throw Error('proof_failed');
    showPersistedBtcProof(document,result);
    attempt('Новая подпись BTC проверена и сохранена.');
   }catch(e){if(e?.message==='extension_pending')recoveryPending=true;if(!controller.signal.aborted)attempt('BTC: '+({metamask_not_detected:'MetaMask не обнаружен. На телефоне используйте ссылку «Открыть CryptoS Wallet2027 в MetaMask Mobile», на ПК — Chrome с расширением. Новая подпись не получена.',metamask_ambiguous:'Обнаружено несколько MetaMask Bitcoin провайдеров. Отключите лишние расширения.',metamask_sdk_unavailable:'Модуль официального MetaMask Bitcoin API недоступен. Новая подпись не получена.',metamask_api_unavailable:'Не удалось получить ответ Multichain API MetaMask. Если вы уже внутри MetaMask Mobile, обновите приложение; Bitcoin API должен поддерживать подпись BIP-322. Новая подпись не получена.',unisat_not_detected:'UniSat с поддержкой BIP-322 не обнаружен. Используйте официальный кошелёк в совместимом браузере или Chrome на ПК.',not_detected:'Keeper не предоставил Bitcoin connect/signMessage в этом браузере. Нужна совместимая официальная сборка Keeper Chrome. Повторное подключение без обновления не поможет. Новая подпись не подтверждена.',native_bip322_unavailable:'Bitcoin-провайдер вернул подпись не в формате BIP-322 simple; новая подпись не подтверждена',extension_rejected:'Запрос подключения отклонён в расширении',extension_sign_rejected:'Подпись сообщения отклонена в расширении. Новая подпись не получена.',extension_timeout:'Расширение не ответило вовремя. Закройте старый запрос в MetaMask и повторите проверку.',extension_sign_failed:'Расширение не вернуло действительную подпись сообщения. Закройте старый запрос и повторите проверку.',signature_invalid:'Подпись не соответствует формату BIP-322 simple. Новая подпись не подтверждена.',extension_pending:'В Bitcoin-расширении уже открыт запрос подключения. Откройте расширение Chrome вручную; кнопка отмены сбрасывает только ожидание на странице.',extension_unauthorized:'Bitcoin-провайдер не разрешил доступ к Bitcoin-аккаунту',extension_connect_failed:'Bitcoin-провайдер обнаружен, но отклонил вызов подключения. Проверьте доступ расширения к этому сайту в Chrome.',unsupported:'Расширение не предоставляет Bitcoin connect/signMessage',address_mismatch:'Адрес расширения не совпадает с настроенным BTC-адресом'}[e?.message]||'Ошибка. Этап: '+stage));}
   finally{if(metaSdk)await metaSdk.close().catch(()=>{});extensionPending=false;clearTimeout(timer);stop();}
  };start.addEventListener('click',()=>connectSelected('keeper'));uniStart?.addEventListener('click',()=>connectSelected('unisat'));metaStart?.addEventListener('click',()=>connectSelected('metamask'));
 }
}

if(typeof document!=='undefined'){
 const start=get('personal-btc-mobile-start'),qr=get('personal-btc-qr'),cancel=get('personal-btc-mobile-cancel'),status=get('personal-btc-mobile-status'),open=get('personal-btc-open');
 if(start&&qr&&cancel&&status&&open){
  let current=null;
  const attempt=message=>reportBtcAttempt(document,'personal-btc-mobile-attempt',message);
  const storage=()=>{try{return window.sessionStorage;}catch{return null;}};
  const launch=get('personal-btc-keeper-launch');if(launch){launch.setAttribute('href',keeperLaunchHref(navigator.userAgent));launch.textContent=/Android/i.test(navigator.userAgent)?'Открыть Keeper на Android':'Статус поддержки BTC в Keeper (GitHub)';}
  const previous=readBtcDiagnostic(storage());
  if(previous&&status.dataset.btcPersisted!=='true')attempt('BTC: предыдущая попытка — '+previous.outcome+'. Этап: '+previous.stage+'.');
  let cancelled=false;
  cancel.addEventListener('click',()=>{if(!current)return;cancelled=true;const d=readBtcDiagnostic(storage());if(d)saveBtcDiagnostic(storage(),d.stage,'cancelled');current?.abort();});
  start.addEventListener('click',async()=>{
   if(current||start.disabled)return;
   const controller=new AbortController();current=controller;cancelled=false;setBtcControlsBusy(document,true);cancel.hidden=false;
   let stage='инициализация';
   const hideLink=()=>setKeeperBtcPairingLink(open,null,navigator.userAgent);
   const wipePairing=()=>{hideLink();qr.hidden=true;qr.getContext('2d')?.clearRect(0,0,qr.width,qr.height);};
   const timer=setTimeout(()=>{saveBtcDiagnostic(storage(),stage,'timeout');attempt('BTC: время ожидания истекло. Этап: '+stage);controller.abort();},120000);
   controller.signal.addEventListener('abort',wipePairing,{once:true});
   const report=value=>{if(controller.signal.aborted)return;stage=value;saveBtcDiagnostic(storage(),stage,'pending');attempt('BTC: '+value);};
   wipePairing();report(stage);
   try{
    const {startBitcoinPreflight}=await import('/account/wallet/walletconnect-bundle.mjs');
    const result=await startBitcoinPreflight({canvas:qr,signal:controller.signal,onStage:report,onUri:uri=>{if(!controller.signal.aborted){setKeeperBtcPairingLink(open,uri,navigator.userAgent);report('ожидание сессии — QR или ссылка на телефоне');}},onQrReady:()=>{if(!controller.signal.aborted)qr.hidden=false;},onPaired:()=>{wipePairing();report('сессия согласована');},issueChallenge:address=>postPersonalProof('challenge',{address},{signal:controller.signal,api:'/api/account/wallet/personal-btc-proof/'}),verifyProof:(address,signature)=>postPersonalProof('verify',{address,signature},{signal:controller.signal,api:'/api/account/wallet/personal-btc-proof/'})});
    if(controller.signal.aborted)throw Error('cancelled');
    if(result?.asset!=='BTC'||result.ownershipVerified!==true||result.persisted!==true||result.financialActivation!==false||result.paymentsEnabled!==false)throw Error('BTC proof failed');
    try{storage()?.removeItem('wallet2027-btc-diagnostic-v1');}catch{}
    showPersistedBtcProof(document,result);
    attempt('Новая подпись BTC проверена и сохранена.');
   }catch(error){const outcome=controller.signal.aborted?(cancelled?'cancelled':'timeout'):'failed';saveBtcDiagnostic(storage(),stage,outcome);attempt(controller.signal.aborted?'BTC: '+outcome+'. Этап: '+stage:btcMobileFailure(error,stage));}
   finally{clearTimeout(timer);wipePairing();cancel.hidden=true;current=null;setBtcControlsBusy(document,false);}
  });
 }
}


const BTC_PAIR_API='/api/account/wallet/personal-btc-proof/';
if(typeof document!=='undefined'){
 const start=get('btc-pair-start'), code=get('btc-pair-owner-code'), info=get('btc-pair-owner-status'), check=get('btc-pair-check'), label=get('btc-pair-owner-label'), address=get('personal-proof-address-BTC');
 if(start&&code&&info&&check&&label&&address){
  let expires=0,busy=false,timer=null;
  const clear=()=>{clearInterval(timer);timer=null;expires=0;code.value='';code.hidden=true;label.hidden=true;check.hidden=true;start.disabled=false;};
  const poll=async()=>{
   if(busy||!expires)return;
   if(Date.now()>=expires){clear();info.textContent='Код истёк. Создайте новый.';return;}
   busy=true;
   try{
    const result=await postPersonalProof('pair-finish',{code:code.value},{api:BTC_PAIR_API,timeoutMs:10000});
    if(result.status==='pending')return;
    clear();
    if(result.status==='verified'&&showPersistedBtcProof(document,result)){info.textContent='Подпись с телефона проверена и сохранена в Neon. BTC синхронизирован.';}
    else info.textContent='Подпись не подтверждена. Создайте новый код.';
   }catch{info.textContent='Не удалось получить результат. Повторите проверку, пока код действует.';}
   finally{busy=false;}
  };
  start.addEventListener('click',async()=>{
   if(busy)return;clear();start.disabled=true;busy=true;info.textContent='Создаём запрос только на подпись BTC…';
   try{
    const result=await postPersonalProof('pair-start',{address:address.value},{api:BTC_PAIR_API,timeoutMs:15000});
    if(!/^[a-f0-9]{24}$/.test(result.code||'')||!Number.isFinite(result.expiresAt)||result.expiresAt<=Date.now())throw Error('pair_unavailable');
    expires=result.expiresAt;code.value=result.code;code.hidden=false;label.hidden=false;check.hidden=false;
    info.textContent='На телефоне в MetaMask откройте «Сопряжение BTC с компьютером» и введите код. Подтвердите только сообщение. Оставьте эту страницу открытой.';
    timer=setInterval(()=>{if(document.visibilityState!=='hidden')void poll();},8000);
   }catch{clear();info.textContent='Не удалось создать код. Проверьте вход владельца через Google на ПК.';}
   finally{busy=false;}
  });
  check.addEventListener('click',()=>void poll());
  window.addEventListener('pagehide',clear);
 }
 const mobileCode=get('btc-pair-code'),sign=get('btc-pair-sign'),mobileStatus=get('btc-pair-mobile-status');
 if(mobileCode&&sign&&mobileStatus){
  const discovery=discoverMetaMaskBitcoin(window);
  window.addEventListener('pagehide',()=>discovery.close());
  sign.addEventListener('click',async()=>{
   if(sign.disabled)return;
   const code=mobileCode.value.trim().toLowerCase();
   if(!/^[a-f0-9]{24}$/.test(code)){mobileStatus.textContent='Введите одноразовый код с компьютера.';return;}
   sign.disabled=true;mobileCode.disabled=true;
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),120000);
   let sdk=null;
   try{
    mobileStatus.textContent='Получаем запрос подписи…';
    const challenge=await postPersonalProof('pair-exchange',{code},{api:BTC_PAIR_API,signal:ctrl.signal});
    let wallet=await waitForMetaMaskBitcoin(discovery,ctrl.signal);
    if(!wallet){
     if(discovery.count()>1)throw Error('metamask_ambiguous');
     const {openMetaMaskBitcoin}=await import('/account/wallet/personal/metamask-btc-bundle.mjs');
     sdk=await openMetaMaskBitcoin({signal:ctrl.signal});if(sdk)wallet=adaptMetaMaskBitcoin(sdk.wallet,{rawMessage:true});
    }
    if(!wallet)throw Error('metamask_not_detected');
    const result=await connectDesktopBitcoin({wallet,address:challenge.address,signal:ctrl.signal,onStage:stage=>{mobileStatus.textContent='BTC: '+stage;},issueChallenge:async()=>challenge,verifyProof:async(_address,signature)=>postPersonalProof('pair-exchange',{code,signature},{api:BTC_PAIR_API,signal:ctrl.signal})});
    if(result?.received!==true||result.ownershipVerified!==true||result.persisted!==false||result.financialActivation!==false||result.paymentsEnabled!==false)throw Error('signature_invalid');
    mobileCode.value='';mobileStatus.textContent='Подпись телефона криптографически проверена. Компьютер должен получить её и сохранить в Neon. Переводов нет.';
   }catch(error){
    const messages={metamask_not_detected:'MetaMask Bitcoin API не обнаружен. Откройте эту страницу внутри приложения MetaMask.',metamask_api_unavailable:'MetaMask Mobile не предоставил Bitcoin API. Подпись не получена.',address_mismatch:'Bitcoin-адрес на телефоне отличается от адреса ПК.',signature_invalid:'Сервер не подтвердил подпись.',pair_unavailable:'Код истёк или уже использован. Создайте новый код на ПК.'};
    mobileStatus.textContent=messages[error?.message]||'Подпись не получена. Проверьте MetaMask и создайте новый код на ПК.';
   }finally{clearTimeout(timer);if(sdk)await sdk.close().catch(()=>{});sign.disabled=false;mobileCode.disabled=false;}
  });
 }
}
