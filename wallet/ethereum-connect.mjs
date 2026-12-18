export const ETHEREUM_BYBIT_RECIPIENT='0x1ce523917948e0e617da385d3c3ba9dd21ceb350';
const API='/api/account/ethereum/';
const OWNER_ADDRESSES=new Set(['0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3']);
async function post(path,body,fetcher=fetch){
 const response=await fetcher(API+path,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Error(data?.error||'wallet_request_failed');
 return data;
}
export function bybitEthereumProvider(target=globalThis){
 const provider=target.bybitWallet;
 if(!provider||typeof provider.request!=='function')throw Error('Откройте кабинет в Chrome с подключённым расширением Bybit Wallet.');
 return provider;
}
export async function discoverEthereumWallets(target=globalThis){
 const wallets=new Map(), blocked=new Set();
 const listener=event=>{
  const p=event.detail?.provider, info=event.detail?.info;
  if(!p||typeof p.request!=='function')return;
  if(info?.rdns==='io.metamask'||p.isMetaMask===true){blocked.add(p);wallets.delete(p);return;}
  if(!blocked.has(p))wallets.set(p,{provider:p,name:typeof info?.name==='string'?info.name.slice(0,80):'Ethereum wallet'});
 };
 target.addEventListener?.('eip6963:announceProvider',listener);
 try{
  if(typeof target.dispatchEvent==='function')target.dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise(resolve=>setTimeout(resolve,300));
 }finally{target.removeEventListener?.('eip6963:announceProvider',listener);}
 if(wallets.size===0){
  const p=target.ethereum;
  if(p&&typeof p.request==='function'&&p.isMetaMask!==true&&!blocked.has(p))wallets.set(p,{provider:p,name:'Ethereum wallet (browser)'});
 }
 return [...wallets.values()];
}
export async function discoverEthereumProvider(target=globalThis){
 const wallets=await discoverEthereumWallets(target);
 if(wallets.length>1)throw Error('Multiple Ethereum providers detected; select one wallet in the browser');
 return wallets[0]?.provider;
}
export async function connectEthereumOwner({provider,fetcher=fetch}={}){
 provider=provider??await discoverEthereumProvider();
 if(!provider||typeof provider.request!=='function')throw Error('A compatible non-MetaMask EIP-1193 wallet is not available');
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!Array.isArray(accounts)||accounts.length!==1||!/^0x[0-9a-fA-F]{40}$/.test(accounts[0]))throw Error('Select exactly one Ethereum account');
 const chain=await provider.request({method:'eth_chainId'});
 if(chain!=='0x1')throw Error('Switch your wallet to Ethereum Mainnet');
 const address=accounts[0];
 if(!OWNER_ADDRESSES.has(address.toLowerCase()))throw Error('Connected wallet does not match the designated project owner address');
 const challenge=await post('challenge',{address},fetcher);
 if(typeof challenge.message!=='string'||!Number.isSafeInteger(challenge.expiresAt))throw Error('Invalid server challenge');
 // personal_sign signs a one-time message only. No transaction, token approval or transfer is requested.
 const signature=await provider.request({method:'personal_sign',params:[challenge.message,address]});
 if(typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))throw Error('Wallet returned an invalid signature');
 const result=await post('verify',{address,signature},fetcher);
 if(result.verified!==true||result.financialActivation!==false)throw Error('Server did not confirm wallet ownership');
 return {address,verified:true,scope:result.scope,persisted:result.persisted===true};
}

// Registry initialization is independent of public balance and signing UI modules.
if(typeof document!=='undefined' && location.origin==='https://crypto-project-2026.onrender.com' && location.pathname==='/account/wallet/' && !document.querySelector('[data-registry-sync]')){
 const byId=id=>document.getElementById(id);
 const message=byId('ethereum-owner-status');
 if(message){
 const sync=document.createElement('p');sync.setAttribute('aria-live','polite');sync.dataset.registrySync='true';
 message.after(sync);
 let refreshingOwnership=false, lastOwnershipShown=false;
 const refreshOwnership=async()=>{
  if(refreshingOwnership)return;
  refreshingOwnership=true;
  try{
   const response=await fetch('/api/account/wallet/ownership',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(response.status===401||response.status===403)throw Error('Registry authorization required');
   if(!response.ok)throw Error('Registry unavailable');
   const data=await response.json();
   if(!Array.isArray(data.ownership))throw Error('Registry unavailable');
   const rows=data.ownership.filter(row=>['ethereum','ton','tron'].includes(row.network)&&typeof row.address==='string'&&(row.network!=='tron'||row.address==='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E'));
   for(const network of ['ethereum','ton','tron']){
    const section=byId(network==='ethereum'?'ethereum-owner-connect':network+'-project');
    if(!section)continue;
    let indicator=section.querySelector('[data-shared-ownership]');
    if(!indicator){indicator=document.createElement('p');indicator.dataset.sharedOwnership='true';indicator.setAttribute('role','status');section.querySelector('h2').after(indicator);}
    const row=rows.find(entry=>entry.network===network);
    indicator.textContent=row?(network==='ethereum'&&row.address.toLowerCase()!==ETHEREUM_BYBIT_RECIPIENT?'Ранее подтверждённый адрес Ethereum (не текущий Bybit): '+row.address:'Единый реестр: владение подтверждено · '+row.address):'Единый реестр: владение пока не подтверждено.';
   }
   const confirmedEthereum=rows.find(entry=>entry.network==='ethereum');
   if(confirmedEthereum&&confirmedEthereum.address.toLowerCase()===ETHEREUM_BYBIT_RECIPIENT)message.textContent='В реестре есть подтверждение именно текущего адреса Bybit. Финансовая активация отдельно.';
   else if(confirmedEthereum)message.textContent='Прежняя запись сохранена: '+confirmedEthereum.address+'. Она не подтверждает новый адрес Bybit. Приём платежей не активирован.';
   else message.textContent='Подтверждение текущего адреса Bybit отсутствует. Приём платежей не активирован.';
   lastOwnershipShown=true;
   sync.textContent=rows.length?'Подтверждено в едином реестре: '+rows.map(row=>row.network.toUpperCase()+' '+row.address).join(' · ')+'. Финансовая активация отдельно.':'Единый реестр: подтверждённых кошельков пока нет.';
  }catch(error){message.textContent=error.message==='Registry authorization required'?'Для проверки владения Ethereum войдите в личный кабинет.':'Актуальный статус владения Ethereum неизвестен: реестр недоступен.';
   sync.textContent=lastOwnershipShown?'Не удалось обновить единый реестр. Последний успешно полученный статус показан выше; актуальность не проверена.':'Единый реестр временно недоступен. Актуальный статус неизвестен.';}
  finally{refreshingOwnership=false;}
 };
 void refreshOwnership();
 window.addEventListener('wallet-ownership-changed',()=>void refreshOwnership());
 window.addEventListener('online',()=>void refreshOwnership());
 window.addEventListener('pageshow',()=>void refreshOwnership());
 window.addEventListener('focus',()=>void refreshOwnership());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshOwnership();});
 setInterval(()=>{if(!document.hidden)void refreshOwnership();},15000);
 const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Обновить единый реестр';refresh.addEventListener('click',()=>void refreshOwnership());sync.after(refresh);

 }
}
