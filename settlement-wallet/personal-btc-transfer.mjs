// Bitcoin mainnet only. Never stores keys or signs on the server.
export const BTC_SCOPE='bip122:000000000019d6689c085ae165831e93';
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const bech='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
export function parseBtcAmount(value){
 const s=String(value).trim();
 if(!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,8})?$/.test(s))throw Error('amount');
 const [whole,fraction='']=s.split('.');
 const sats=BigInt(whole)*100000000n+BigInt(fraction.padEnd(8,'0'));
 if(sats<=0n||sats>2100000000000000n)throw Error('amount');
 return sats;
}
export async function validateBtcAddress(value,cryptoImpl=globalThis.crypto){
 const address=String(value).trim();
 if(address.length>90)throw Error('address');
 if(/^bc1/i.test(address)){
  if(address!==address.toLowerCase()&&address!==address.toUpperCase())throw Error('address');
  const a=address.toLowerCase(),words=[...a.slice(3)].map(c=>bech.indexOf(c));
  if(words.length<8||words.some(v=>v<0))throw Error('address');
  let check=1;
  for(const v of [3,3,0,2,3,...words]){
   const top=check>>>25;check=((check&0x1ffffff)<<5)^v;
   [0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3].forEach((g,i)=>{if((top>>>i)&1)check^=g;});
  }
  const version=words[0];let bits=0,acc=0,bytes=0;
  for(const v of words.slice(1,-6)){acc=(acc<<5)|v;bits+=5;if(bits>=8){bits-=8;bytes++;}}
  if(bits>=5||((acc<<(8-bits))&255)!==0||version>16||bytes<2||bytes>40||
    (version===0?(check!==1||![20,32].includes(bytes)):check!==0x2bc830a3))throw Error('address');
  return a;
 }
 if(!/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(address))throw Error('address');
 let n=0n;for(const c of address)n=n*58n+BigInt(alphabet.indexOf(c));
 let hex=n.toString(16);if(hex.length%2)hex='0'+hex;
 const leading=address.match(/^1*/)[0].length,raw=new Uint8Array(leading+hex.length/2);
 for(let i=0;i<hex.length;i+=2)raw[leading+i/2]=parseInt(hex.slice(i,i+2),16);
 if(raw.length!==25||![0,5].includes(raw[0]))throw Error('address');
 const hash=new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',await cryptoImpl.subtle.digest('SHA-256',raw.slice(0,21))));
 if(!raw.slice(21).every((x,i)=>x===hash[i]))throw Error('address');
 return address;
}
export async function assertBtcSession(client,owner){
 const session=await client.getSession();
 const accounts=session?.sessionScopes?.[BTC_SCOPE]?.accounts;
 if(!Array.isArray(accounts)||!accounts.includes(BTC_SCOPE+':'+owner))throw Error('account');
}
export async function submitBtcTransfer(client,owner,recipient,amount){
 const from=await validateBtcAddress(owner),to=await validateBtcAddress(recipient),sats=parseBtcAmount(amount);
 if(from===to)throw Error('self');
 await assertBtcSession(client,from);
 // Explicit account and scope match the official MetaMask Bitcoin adapter's sendTransfer RPC.
 const result=await client.invokeMethod({scope:BTC_SCOPE,request:{method:'sendTransfer',params:{recipients:[{address:to,amount:sats.toString()}],account:{address:from}}}});
 if(!/^[a-f0-9]{64}$/i.test(result?.txid||''))throw Error('unknown_result');
 return result.txid;
}
// Keep Wallet Standard discovery alive before the owner clicks; some
// extensions register immediately and do not expose a global ethereum object.
export function discoverBtcPaymentWallet(target=window){
 const wallets=new Set();
 const api={register(...items){for(const w of items)if(/^(MetaMask|MetaMask Bitcoin)$/i.test(w?.name||'')&&w.chains?.includes('bitcoin:mainnet')&&typeof w.features?.['bitcoin:connect']?.connect==='function')wallets.add(w);}};
 const listener=e=>{if(typeof e.detail==='function')e.detail(api);};
 target.addEventListener('wallet-standard:register-wallet',listener);
 const refresh=()=>target.dispatchEvent(new CustomEvent('wallet-standard:app-ready',{detail:api}));
 refresh();
 return {refresh,select:()=>{if(wallets.size>1)throw Error('ambiguous');return [...wallets][0]||null;},close:()=>target.removeEventListener('wallet-standard:register-wallet',listener)};
}
export async function waitBtcPaymentWallet(discovery,{timeoutMs=2500}={}){
 if(!discovery)return null;
 const deadline=Date.now()+timeoutMs;
 do{discovery.refresh();const wallet=discovery.select();if(wallet)return wallet;await new Promise(r=>setTimeout(r,250));}while(Date.now()<deadline);
 return null;
}
const hasClient=client=>typeof client?.invokeMethod==='function'&&typeof client?.getSession==='function';
const satsProvider=wallet=>wallet?.features?.['sats-connect:']?.provider;
export const supportsBtcPayment=wallet=>hasClient(wallet?.client)||typeof satsProvider(wallet)?.request==='function';
function rpcResult(response){
 if(response?.error){const e=Error('rpc');e.code=response.error.code;throw e;}
 if(!response||!Object.hasOwn(response,'result'))throw Error('response');
 return response.result;
}
// Wallet Standard native extension may not expose its internal client.
// The documented Sats Connect v4 API is then used, but only for a single
// active payment account matching the persisted address and Mainnet.
// Read existing authorization first. Wallet Standard connect() is only
// called by an explicit click, never by polling or repeated recovery.
export async function restoreBtcPaymentRail(wallet,owner,explicitClient=null){
 const client=explicitClient||wallet?.client;
 if(hasClient(client)){
  const session=await client.getSession();
  const accounts=session?.sessionScopes?.[BTC_SCOPE]?.accounts;
  if(!Array.isArray(accounts)||!accounts.includes(BTC_SCOPE+':'+owner))return null;
  return buildBtcPaymentRail(wallet,owner,client);
 }
 const live=wallet?.accounts;
 if(!Array.isArray(live)||live.length!==1||live[0]?.address!==owner||
    (live[0].chains&&!live[0].chains.includes('bitcoin:mainnet')))return null;
 // A live authorized account is required before any Sats Connect query.
 return buildBtcPaymentRail(wallet,owner,explicitClient);
}
export async function connectBtcPaymentRail(wallet,owner,explicitClient=null){
 const existing=await restoreBtcPaymentRail(wallet,owner,explicitClient);
 if(existing)return existing;
 const connect=wallet?.features?.['bitcoin:connect']?.connect;
 if(typeof connect!=='function')throw Error('provider');
 const {accounts}=await wallet.features['bitcoin:connect'].connect({purposes:['payment']});
 if(!Array.isArray(accounts)||!accounts.some(a=>a?.address===owner&&(!a.chains||a.chains.includes('bitcoin:mainnet'))))throw Error('account');
 return buildBtcPaymentRail(wallet,owner,explicitClient);
}
async function buildBtcPaymentRail(wallet,owner,explicitClient=null){
 const client=explicitClient||wallet.client;
 if(hasClient(client)){
  await assertBtcSession(client,owner);
  return {verify:()=>assertBtcSession(client,owner),send:(to,amount)=>submitBtcTransfer(client,owner,to,amount)};
 }
 const provider=satsProvider(wallet);
 if(typeof provider?.request!=='function')throw Error('payments_unsupported');
 const info=rpcResult(await provider.request('getInfo',{}));
 if(!Array.isArray(info?.methods)||!info.methods.includes('sendTransfer'))throw Error('payments_unsupported');
 const verify=async()=>{
  const data=rpcResult(await provider.request('getAddresses',{purposes:['payment'],message:'Verify Bitcoin payment account'}));
  const addresses=data?.addresses?.filter(a=>a?.purpose==='payment');
  if(data?.network?.bitcoin?.name!=='Mainnet'||!Array.isArray(addresses)||addresses.length!==1||addresses[0].address!==owner)throw Error('account');
  // If the wallet exposes its live accounts, reject a changed or ambiguous account.
  const live=wallet.accounts;
  if(Array.isArray(live)&&(live.length!==1||live[0]?.address!==owner))throw Error('account');
 };
 await verify();
 return {verify,send:async(recipient,amount)=>{
  const from=await validateBtcAddress(owner),to=await validateBtcAddress(recipient),sats=parseBtcAmount(amount);
  if(from===to)throw Error('self');
  await verify();
  const result=rpcResult(await provider.request('sendTransfer',{recipients:[{address:to,amount:Number(sats)}]}));
  if(!/^[a-f0-9]{64}$/i.test(result?.txid||''))throw Error('unknown_result');
  return result.txid;
 }};
}
export function isPendingBtcConnection(error){
 return [error?.code,error?.rpcCode,error?.cause?.code,error?.data?.originalError?.code].some(c=>Number(c)===-32002);
}
export async function waitBtcPaymentApproval(wallet,owner,explicitClient=null,{timeoutMs=30000,intervalMs=1000}={}){
 const deadline=Date.now()+timeoutMs;
 do{
  try{const restored=await restoreBtcPaymentRail(wallet,owner,explicitClient);if(restored)return restored;}
  catch(e){if(!isPendingBtcConnection(e))throw e;}
  if(Date.now()>=deadline)return null;
  await new Promise(r=>setTimeout(r,Math.min(intervalMs,deadline-Date.now())));
 }while(true);
}
export function btcPaymentConnectError(error,stage){
 const code=Number(error?.code??error?.cause?.code??error?.data?.originalError?.code);
 if(code===4001)return 'Запрос подключения отклонён в MetaMask.';
 if(isPendingBtcConnection(error))return 'В MetaMask уже открыт запрос. Откройте расширение и завершите его.';
 if(code===4100)return 'MetaMask не разрешил доступ к Bitcoin-аккаунту.';
 const messages={account:'Выбран другой BTC-адрес или сеть. Перевод запрещён.',ambiguous:'Обнаружено несколько MetaMask Bitcoin провайдеров. Оставьте один.',provider:'MetaMask Bitcoin API не обнаружен. На ПК откройте кабинет в Chrome с MetaMask, на телефоне — внутри MetaMask Mobile.',payments_unsupported:'MetaMask найден, но эта версия не предоставляет API отправки Bitcoin. Обновите официальное приложение.',metamask_api_unavailable:'Multichain API MetaMask не ответил. Проверьте, что кошелёк разблокирован и разрешён доступ к этому сайту.',response:'MetaMask вернул неподдерживаемый ответ.',rpc:'MetaMask отклонил запрос Bitcoin API.'};
 return messages[error?.message]||'Не удалось подключиться: '+stage+'. Проверьте окно MetaMask.';
}
export function mountBtcPayment(root=document,loadWallet=()=>import('/account/wallet/personal/metamask-btc-bundle.mjs')){
 const panel=root.getElementById('personal-btc-payment');if(!panel)return;
 const get=id=>root.getElementById('personal-btc-'+id);
 const owner=panel.dataset.owner,verified=panel.dataset.verified==='true';
 const copy=get('copy'),receive=get('receive'),recipient=get('recipient'),amount=get('amount'),preview=get('preview'),send=get('send'),status=get('payment-status'),connect=get('payment-connect');
 let sdk=null,rail=null,draft=null,busy=false,pendingWallet=null,pendingClient=null;
 const discovery=typeof window!=='undefined'?discoverBtcPaymentWallet(window):null;
 const update=()=>{connect.textContent=pendingWallet?'Проверить разрешение MetaMask':'Подключить MetaMask для переводов BTC';connect.disabled=busy||!verified;preview.disabled=busy||!rail;send.disabled=busy||!draft;recipient.disabled=busy;amount.disabled=busy;};
 const clear=()=>{draft=null;update();};
 if(verified)validateBtcAddress(owner).then(a=>{receive.value=a;copy.disabled=false;}).catch(()=>{status.textContent='Настроенный BTC-адрес недействителен.';});
 copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(receive.value);status.textContent='BTC-адрес скопирован. Выберите Bitcoin Mainnet на бирже.';}catch{receive.select();status.textContent='Скопируйте выделенный адрес вручную.';}});
 connect.addEventListener('click',async()=>{
  if(busy||!verified)return;busy=true;rail=null;clear();
  let stage='поиск MetaMask Bitcoin',wallet=pendingWallet;
  try{
   if(!wallet){
    await sdk?.close();sdk=null;
    status.textContent=stage+'…';
    wallet=await waitBtcPaymentWallet(discovery);
    if(!wallet||!supportsBtcPayment(wallet)){
     stage='официальный Multichain API';status.textContent=stage+'…';
     const {openMetaMaskBitcoin}=await loadWallet();
     sdk=await openMetaMaskBitcoin({signal:new AbortController().signal});
     if(sdk)wallet=sdk.wallet;
    }
    if(!wallet)throw Error('provider');
    stage='подключение BTC-аккаунта';status.textContent='Ожидаем окно подтверждения MetaMask…';
    try{rail=await connectBtcPaymentRail(wallet,owner,sdk?.client);}
    catch(e){if(!isPendingBtcConnection(e))throw e;pendingWallet=wallet;pendingClient=sdk?.client||null;}
   }
   if(pendingWallet){
    stage='ожидание ранее открытого запроса';
    status.textContent='MetaMask сообщает о ранее открытом запросе. Проверяем разрешение без повторного запроса…';
    rail=await waitBtcPaymentApproval(pendingWallet,owner,pendingClient);
    if(!rail){status.textContent='Разрешение пока не получено. Если окно не видно, откройте MetaMask, закройте старый запрос, затем обновите страницу и подключитесь снова. Можно проверить разрешение без нового запроса.';return;}
    pendingWallet=null;pendingClient=null;
   }
   status.textContent='MetaMask подключён к сохранённому адресу Bitcoin Mainnet. Подтвердите перевод отдельно.';
  }catch(e){rail=null;pendingWallet=null;pendingClient=null;try{await sdk?.close();}catch{}sdk=null;status.textContent=btcPaymentConnectError(e,stage);}

  finally{busy=false;update();}
 });
 for(const input of [recipient,amount])input.addEventListener('input',()=>{clear();status.textContent=rail?'Параметры изменены. Подготовьте перевод заново.':'Сначала подключите MetaMask для переводов BTC.';});
 preview.addEventListener('click',async()=>{
  if(busy||!rail)return;busy=true;clear();
  try{const to=await validateBtcAddress(recipient.value),sats=parseBtcAmount(amount.value);if(to===owner)throw Error('self');await rail.verify();draft={to,amount:amount.value.trim()};status.textContent='Получатель: '+to+' · '+sats.toString()+' sat. Комиссию и итоговую сумму покажет MetaMask перед подтверждением. Для биржи проверьте сеть и минимальный депозит.';}
  catch{status.textContent='Проверьте адрес Bitcoin Mainnet, сумму (до 8 знаков) и подключённый аккаунт.';}
  finally{busy=false;update();}
 });
 send.addEventListener('click',async()=>{
  if(busy||!draft||!rail)return;
  const current=draft;busy=true;clear();
  try{const to=await validateBtcAddress(recipient.value);if(to!==current.to||amount.value.trim()!==current.amount)throw Error('changed');status.textContent='Подтвердите адрес, сумму и комиссию в MetaMask. Не закрывайте страницу.';const txid=await rail.send(to,current.amount);status.textContent='MetaMask вернул TXID: '+txid+'. Статус подтверждений проверьте в Bitcoin Mainnet.';const link=get('tx-link');link.href='https://mempool.space/tx/'+txid;link.hidden=false;}
  catch{status.textContent='Отправка не подтверждена приложением. Проверьте историю MetaMask перед повтором: операция могла быть отправлена.';}
  finally{busy=false;update();}
 });
 update();
}
if(typeof document!=='undefined')mountBtcPayment();
