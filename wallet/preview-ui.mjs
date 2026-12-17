import {TRON_OWNER,TRON_ORIGIN,keeperTronAccountState,requestKeeperTronAccounts,waitKeeperTronCapabilities,challengeExpiry,mobileSignUrl,hasTronSignatureFormat,normalizeSignature} from './tron-signing.mjs';
import {connectEthereumOwner,discoverEthereumWallets,bybitEthereumProvider} from './ethereum-connect.mjs';
import {previewAddress} from './address-preview.mjs';
import {readPublicBalance} from './balance.mjs';
import {readPublicTokens} from './tokens.mjs';
import {readPublicHistory} from './history.mjs';
import {readTransfers} from './transfers.mjs';
let transferController, historyController;
function resetTransfers(){
 transferController?.abort(); transferController=undefined; byId('transfers-list').replaceChildren(); byId('transfers-status').textContent=''; byId('load-transfers').disabled=false;
}
let generation=0, controller, tokenController, tokenRows=[], shown=0;
function resetTokens(){
 tokenController?.abort(); tokenController=undefined; tokenRows=[]; shown=0;
 byId('tokens').hidden=true; byId('tokens-list').replaceChildren(); byId('tokens-status').textContent=''; byId('more-tokens').hidden=true; byId('load-tokens').disabled=false;
}
function moreTokens(){
 for(const t of tokenRows.slice(shown,shown+50)){
  const li=document.createElement('li');
  li.textContent=(t.symbol||t.name||'ERC-20')+' · '+t.address+' · '+(t.amount??'баланс недоступен');
  byId('tokens-list').append(li);
 }
 shown=Math.min(shown+50,tokenRows.length); byId('more-tokens').hidden=shown>=tokenRows.length;
}

const byId=id=>document.getElementById(id);
const result=byId('result'), explorer=byId('explorer'), status=byId('status');
function clear(){
 generation++; controller?.abort(); resetTokens(); resetTransfers(); byId('transfers').hidden=true; byId('transfer-filter').value='all';
 historyController?.abort(); historyController=undefined; byId('history').hidden=true; byId('history-list').replaceChildren(); byId('history-status').textContent=''; byId('load-history').disabled=false;
 byId('balance').textContent='';
 result.hidden=true;
 explorer.removeAttribute('href');
 for(const id of ['network-name','chain','public-address','mode'])byId(id).textContent='';
 status.textContent='';
}
byId('network').addEventListener('change',clear);
byId('address').addEventListener('input',clear);
byId('lookup').addEventListener('submit',async event=>{
 event.preventDefault();
 clear();
 try{
  const p=previewAddress(byId('network').value,byId('address').value);
  byId('network-name').textContent=p.network;
  byId('chain').textContent=String(p.chainId);
  byId('public-address').textContent=p.address;
  byId('mode').textContent=p.testnet?'Тестовая сеть.':'Основная сеть. Только просмотр.';
  explorer.href=p.explorer;
  result.hidden=false;
  byId('tokens').hidden=byId('network').value==='shadownet';
  byId('history').hidden=byId('tokens').hidden;
  byId('transfers').hidden=byId('tokens').hidden;
  status.textContent='Формат адреса корректен. Владение не проверено.';
  const g=generation, network=byId('network').value;
  controller=new AbortController();
  byId('balance').textContent='Получаем публичный баланс…';
  try {
   const b=await readPublicBalance(network,p.address,{signal:controller.signal});
   if(g===generation)byId('balance').textContent=b.amount+' '+b.currency+(b.testnet?' (тестовые)':'')+' — '+b.source;
  } catch {if(g===generation)byId('balance').textContent='Баланс недоступен. Повторите запрос позже.';}
 }catch{status.textContent='Выберите сеть и введите корректный публичный адрес.';}
});

byId('more-tokens').addEventListener('click',moreTokens);
byId('load-tokens').addEventListener('click',async()=>{
 if(byId('tokens').hidden||byId('load-tokens').disabled)return;
 const g=generation, network=byId('network').value,address=byId('address').value;
 const c=new AbortController(); tokenController=c;
 byId('load-tokens').disabled=true; byId('tokens-list').replaceChildren(); tokenRows=[]; shown=0; byId('more-tokens').hidden=true;
 byId('tokens-status').textContent='Загружаем токены…';
 try{
  const r=await readPublicTokens(network,address,{signal:c.signal});
  if(g!==generation||tokenController!==c)return;
  tokenRows=r.balances; moreTokens();
  byId('tokens-status').textContent=(r.testnet?'Тестовая сеть. ':'')+(r.source==='ethereum-rpc'?'PublicNode RPC: только UNI, WETH, USDC, USDT. ':'')+(r.incomplete?'Данные неполные. ': '')+(tokenRows.length?'Получено записей: '+tokenRows.length:(r.source==='ethereum-rpc'?'Среди проверенных токенов ненулевых остатков нет.':'Blockscout не вернул балансы ERC-20.'));
 }catch(error){if(g===generation&&tokenController===c){const reason=error?.name==='TimeoutError'?'TIMEOUT':error?.name==='AbortError'?'ABORTED':error?.name==='TypeError'?'RESPONSE_OR_NETWORK':error?.message==='Token balances unavailable'?'HTTP_ERROR':'UNAVAILABLE';byId('tokens-status').textContent='Балансы токенов недоступны. Код: '+reason+'. Повторите позже.';}}
 finally{if(g===generation&&tokenController===c){tokenController=undefined;byId('load-tokens').disabled=false;}}
});

byId('load-history').addEventListener('click',async()=>{
 if(byId('history').hidden||byId('load-history').disabled)return;
 const g=generation,c=new AbortController(); historyController=c;
 byId('load-history').disabled=true; byId('history-list').replaceChildren(); byId('history-status').textContent='Загружаем историю…';
 try{
  const r=await readPublicHistory(byId('network').value,byId('address').value,{signal:c.signal});
  if(g!==generation||historyController!==c)return;
  for(const t of r.rows){
   const li=document.createElement('li'),a=document.createElement('a');
   const direction={in:'Входящая',out:'Исходящая',self:'На свой адрес'}[t.direction];
   const status={ok:'Успешно',error:'Ошибка',unknown:'Статус неизвестен'}[t.status];
   li.textContent=direction+' · '+status+' · '+(t.value===null?'сумма недоступна':t.value+' ETH'+(r.testnet?' (тестовые)':'')+' (заявлено)')+' · '+(t.timestamp??'время недоступно')+' · ';
   a.href=t.explorer;a.target='_blank';a.rel='noopener noreferrer';a.textContent=t.hash;li.append(a);byId('history-list').append(li);
  }
  byId('history-status').textContent=(r.testnet?'Тестовая сеть. ':'')+'Записей: '+r.rows.length+(r.incomplete?'. Данные неполные':'')+(r.hasMore?'. Есть дополнительные страницы в обозревателе.':'');
 }catch{if(g===generation&&historyController===c)byId('history-status').textContent='История недоступна. Повторите позже.';}
 finally{if(g===generation&&historyController===c){historyController=undefined;byId('load-history').disabled=false;}}
});

byId('transfer-filter').addEventListener('change',resetTransfers);
byId('load-transfers').addEventListener('click',async()=>{
 if(byId('transfers').hidden||byId('load-transfers').disabled)return;
 resetTransfers();const g=generation,c=new AbortController();transferController=c;
 byId('load-transfers').disabled=true;byId('transfers-status').textContent='Загружаем переводы…';
 try{
 const r=await readTransfers(byId('network').value,byId('address').value,byId('transfer-filter').value,{signal:c.signal});
 if(g!==generation||transferController!==c)return;
 for(const t of r.rows){const li=document.createElement('li'),a=document.createElement('a');
 li.textContent=({in:'Входящий',out:'Исходящий',self:'На свой адрес'}[t.direction])+' · '+(t.amount??'сумма недоступна')+' '+(t.symbol||t.name||'ERC-20')+(r.testnet?' (тестовые)':'')+' · Контракт: '+t.address+' · От: '+t.from+' · Кому: '+t.to+' · ';
 a.href=t.explorer;a.target='_blank';a.rel='noopener noreferrer';a.textContent=t.hash;li.append(a);byId('transfers-list').append(li);}
 byId('transfers-status').textContent=(r.testnet?'Тестовая сеть. ':'')+'Записей: '+r.rows.length+(r.incomplete?'. Данные неполные':'')+(r.hasMore?'. Есть дополнительные страницы в обозревателе.':'');
 }catch{if(g===generation&&transferController===c)byId('transfers-status').textContent='Переводы недоступны. Повторите позже.';}
 finally{if(g===generation&&transferController===c){transferController=undefined;byId('load-transfers').disabled=false;}}
});

import {TON_RECEIVE,readTonPreview} from './ton-preview.mjs';
byId('ton-address').textContent=TON_RECEIVE;
byId('load-ton').addEventListener('click',async()=>{
 const button=byId('load-ton');if(button.disabled)return;button.disabled=true;
 byId('ton-status').textContent='Получаем публичные данные…';
 byId('ton-balance').textContent='';byId('usdt-balance').textContent='';byId('ton-incoming').replaceChildren();
 try{const r=await readTonPreview();
 byId('ton-balance').textContent='TON: '+(r.ton??'недоступен');
 byId('usdt-balance').textContent='USDT: '+(r.usdt??'недоступен');
 byId('ton-status').textContent=r.incoming===null?'История недоступна.': 'Записей индекса: '+r.incoming.length+'. Не является подтверждением зачисления.';
 for(const t of r.incoming??[]){const li=document.createElement('li');li.textContent=t.amount+' USDT · '+t.time+' · '+t.hash;byId('ton-incoming').append(li);}
 }catch{byId('ton-status').textContent='Публичные данные недоступны.';}finally{button.disabled=false;}
});

// Owner-designated public Ethereum address; not proof of control or payment authority.
if(location.origin==='https://crypto-project-2026.onrender.com' && location.pathname==='/account/wallet/'){
 byId('network').value='ethereum';
 byId('address').value='0x61a53b4908a5651e903ca8dc154bc615e821bcf3';
 byId('status').textContent='Адрес Ethereum владельца указан. Владение не проверено. Только просмотр.';
 byId('lookup').requestSubmit();
 // Separate initial requests to respect the shared Mainnet request window.
 const initialGeneration=generation;
 setTimeout(()=>{if(generation===initialGeneration)byId('load-tokens').click();},2200);
 byId('load-ton').click();
 const refreshPublicBalances=()=>{
  if(document.hidden)return;
  if(byId('network').value==='ethereum' && byId('address').value.toLowerCase()==='0x61a53b4908a5651e903ca8dc154bc615e821bcf3'){
   const g=generation;
   void readPublicBalance('ethereum',byId('address').value).then(b=>{if(g===generation)byId('balance').textContent=b.amount+' '+b.currency+' — '+b.source;}).catch(()=>{if(g===generation)byId('balance').textContent='Баланс недоступен. Повторите запрос позже.';});
  }
  byId('load-ton').click();
 };
 let lastRefresh=Date.now();
 const refreshIfDue=()=>{if(document.hidden||Date.now()-lastRefresh<60000)return;lastRefresh=Date.now();refreshPublicBalances();};
 setInterval(refreshIfDue,60000);
 document.addEventListener('visibilitychange',refreshIfDue);
}

const ownerConnect=byId('ethereum-owner-connect');
if(location.origin==='https://crypto-project-2026.onrender.com'&&location.pathname==='/account/wallet/'){
 const button=byId('connect-ethereum'),message=byId('ethereum-owner-status');
 const sync=document.createElement('p');sync.setAttribute('aria-live','polite');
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
   const rows=data.ownership.filter(row=>['ethereum','ton','tron'].includes(row.network)&&typeof row.address==='string'&&(row.network!=='tron'||row.address===TRON_OWNER));
   for(const network of ['ethereum','ton','tron']){
    const section=byId(network==='ethereum'?'ethereum-owner-connect':network+'-project');
    if(!section)continue;
    let indicator=section.querySelector('[data-shared-ownership]');
    if(!indicator){indicator=document.createElement('p');indicator.dataset.sharedOwnership='true';indicator.setAttribute('role','status');section.querySelector('h2').after(indicator);}
    const row=rows.find(entry=>entry.network===network);
    indicator.textContent=row?'Единый реестр: владение подтверждено · '+row.address:'Единый реестр: владение пока не подтверждено.';
   }
   const confirmedEthereum=rows.find(entry=>entry.network==='ethereum');
   if(confirmedEthereum)message.textContent='Владение Ethereum подтверждено и сохранено в едином реестре: '+confirmedEthereum.address+'. Повторная подпись не требуется.';
   else if(!button.disabled)message.textContent='В едином реестре нет подтверждения Ethereum. Начните цифровую подпись.';
   lastOwnershipShown=true;
   sync.textContent=rows.length?'Подтверждено в едином реестре: '+rows.map(row=>row.network.toUpperCase()+' '+row.address).join(' · ')+'. Финансовая активация отдельно.':'Единый реестр: подтверждённых кошельков пока нет.';
  }catch(error){if(!button.disabled)message.textContent=error.message==='Registry authorization required'?'Для проверки владения Ethereum войдите в личный кабинет.':'Актуальный статус владения Ethereum неизвестен: реестр недоступен.';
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
 const choices=document.createElement('div');
 choices.setAttribute('role','group');choices.setAttribute('aria-label','Доступные Ethereum-кошельки');
 button.after(choices);
 message.setAttribute('aria-live','polite');
 button.textContent='Выбрать Ethereum-кошелёк';
 const external=byId('signature-start'),bybit=byId('bybit-ethereum');
 bybit.disabled=false;
 external.disabled=false;
 message.textContent='Проверяем статус владения Ethereum в едином реестре…';
 const qr=document.createElement('canvas');qr.hidden=true;
 qr.setAttribute('role','img');qr.setAttribute('aria-label','QR-код подключения WalletConnect');
 const pairing=document.createElement('div');pairing.hidden=true;
 const uriField=document.createElement('input');uriField.type='text';uriField.readOnly=true;uriField.setAttribute('aria-label','Временная ссылка WalletConnect');uriField.autocomplete='off';uriField.spellcheck=false;
 const copy=document.createElement('button');copy.type='button';copy.textContent='Копировать ссылку подключения';
 const mobileDevice=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const openWallet=document.createElement('a');
 openWallet.textContent='Открыть Trust Wallet на телефоне';
 openWallet.hidden=true;openWallet.rel='noreferrer noopener';
 openWallet.referrerPolicy='no-referrer';
 const hint=document.createElement('p');hint.textContent='На телефоне нажмите «Открыть Trust Wallet на телефоне». Подтвердите подключение, затем цифровую подпись. Не отправляйте временную ссылку другим людям.';
 pairing.append(openWallet,copy,uriField,hint);
 openWallet.addEventListener('click',event=>{
  if(!mobileDevice||!attempt||pairing.hidden||!openWallet.hasAttribute('href'))event.preventDefault();
  else message.textContent='Подтвердите подключение в Trust Wallet, затем подпишите одноразовое сообщение.';
 });
 copy.addEventListener('click',async()=>{
  if(pairing.hidden||!uriField.value)return;
  try{await navigator.clipboard.writeText(uriField.value);message.textContent='Ссылка скопирована. Вставьте её в ваш кошелёк.';}
  catch{uriField.focus();uriField.select();message.textContent='Скопируйте выделенную ссылку вручную.';}
 });
 const cancel=document.createElement('button');
 cancel.type='button';cancel.textContent='Отменить подключение';cancel.hidden=true;
 let attempt=null;
 const clearQr=()=>{qr.getContext('2d')?.clearRect(0,0,qr.width,qr.height);qr.hidden=true;pairing.hidden=true;uriField.value='';openWallet.hidden=true;openWallet.removeAttribute('href');};
 function finish(current,status){
  if(attempt!==current)return;
  attempt=null;clearTimeout(current.timer);clearQr();cancel.hidden=true;
  button.disabled=false;external.disabled=false;bybit.disabled=false;
  if(status)message.textContent=status;
 }
 function stop(status){
  const current=attempt;if(!current)return;
  current.controller.abort();finish(current,status);
 }
 cancel.addEventListener('click',()=>stop('Подключение отменено. Можно повторить без перезагрузки.'));
 button.before(external,cancel,pairing,qr);
 external.addEventListener('click',async()=>{
  if(button.disabled||external.disabled||attempt)return;
  const current={controller:new AbortController(),timer:null};
  attempt=current;
  button.disabled=true;external.disabled=true;bybit.disabled=true;cancel.hidden=false;choices.replaceChildren();
  current.timer=setTimeout(()=>{if(attempt===current)stop('Время ожидания истекло. Начните новое подключение.');},120000);
  try{
   message.textContent='Подготовка WalletConnect…';
   const {startWalletConnect}=await import('/account/wallet/walletconnect-bundle.mjs');
   if(attempt!==current)return;
   const result=await startWalletConnect({
    canvas:qr,signal:current.controller.signal,
    onUri:(uri)=>{if(attempt!==current||typeof uri!=='string'||!uri.startsWith('wc:'))return;uriField.value=uri;pairing.hidden=false;qr.hidden=false;if(mobileDevice&&/^wc:[a-f0-9]{64}@2\?[^\s#]+$/i.test(uri)){openWallet.setAttribute('href','https://link.trustwallet.com/wc?uri='+encodeURIComponent(uri));openWallet.hidden=!mobileDevice;}message.textContent=mobileDevice?'Нажмите «Открыть Trust Wallet на телефоне» для цифровой подписи Ethereum.':'На компьютере не открывайте расширение Trust Wallet: используйте QR или скопируйте временную ссылку в WalletConnect на своём телефоне.';},
    onPaired:()=>{if(attempt!==current)return;clearQr();message.textContent='Подтвердите одноразовую подпись в кошельке.';}
   });
   void refreshOwnership();
   finish(current,'Владение подтверждено сервером: '+result.address+(result.persisted?'. Кошелёк зарегистрирован.':'. Постоянная регистрация не подтверждена.')+' Финансовые операции не активированы.');
  }catch{finish(current,'WalletConnect: подключение или подтверждение не выполнено. Повторите попытку.');}
  finally{finish(current);}
 });

 async function sign(wallet){
  button.disabled=true;external.disabled=true;bybit.disabled=true;choices.replaceChildren();message.textContent='Ожидаем подтверждение в '+wallet.name+'…';
  try{
   const result=await connectEthereumOwner({provider:wallet.provider});
   void refreshOwnership();
   message.textContent='Владение подтверждено сервером: '+result.address+(result.persisted?'. Кошелёк зарегистрирован.':'. Постоянная регистрация не подтверждена.')+' Финансовые операции не активированы.';
  }catch(error){
   message.textContent=error?.code===4001?'Подписание отменено в кошельке.':error?.message==='Switch your wallet to Ethereum Mainnet'?'Переключите кошелёк на Ethereum Mainnet и повторите.':'Подтверждение не выполнено: '+(error?.message||'ошибка сервера')+'.';
  }finally{button.disabled=false;external.disabled=false;bybit.disabled=false;}
 }
 bybit.addEventListener('click',()=>{
  if(button.disabled||attempt)return;
  try{void sign({name:'Bybit Wallet',provider:bybitEthereumProvider(window)});}
  catch(error){message.textContent=error.message;}
 });
 button.addEventListener('click',async()=>{
  if(button.disabled)return;button.disabled=true;choices.replaceChildren();message.textContent='Ищем установленные кошельки…';
  try{
   const wallets=await discoverEthereumWallets();
   if(mobileDevice||!wallets.length){
    const trust=document.createElement('button');trust.type='button';trust.textContent='Trust Wallet — подключить через WalletConnect';
    trust.addEventListener('click',()=>{if(!button.disabled&&!attempt)external.click();});choices.append(trust);
   }
   if(!wallets.length){message.textContent='Выберите Trust Wallet через WalletConnect. Расширение браузера не требуется.';choices.firstElementChild?.focus();return;}
   message.textContent='Выберите кошелёк, содержащий указанный адрес проекта.';
   for(const wallet of wallets){
    const option=document.createElement('button');option.type='button';option.textContent=wallet.name;
    option.addEventListener('click',()=>{if(!button.disabled)void sign(wallet);});choices.append(option);
   }
   choices.firstElementChild?.focus();
  }catch{message.textContent='Не удалось обнаружить кошельки. Повторите поиск.';}
  finally{button.disabled=false;}
 });
}else if(ownerConnect){ownerConnect.hidden=true;}


const keeperButton=byId('connect-tron'),keeperStatus=byId('tron-owner-status');
if(keeperButton&&keeperStatus){
 byId('tron-keeper-address').textContent=TRON_OWNER;
 keeperButton.disabled=false;
 keeperStatus.textContent='Владение TRON не подтверждено. Откройте страницу в браузере Keeper.';
 const connectAddress=byId('keeper-tron-connect-address');
 const showState=c=>{
  keeperStatus.textContent=!c.detected?'Совместимый TRON API не обнаружен. В обычном Chrome его может не быть. Если в браузере Keeper результат тот же, поддержка TIP-191 не подтверждена; не создавайте перевод.':!c.hasAddress?(c.canRequest?'TRON API обнаружен, но адрес не предоставлен. Нажмите «Разрешить чтение адреса TRON».':'TRON API обнаружен, но адрес не предоставлен; распознанный API подключения недоступен.'):!c.addressMatches?'Кошелёк не предоставил выбранный адрес TRON: открыт другой адрес. Выберите нужный аккаунт и повторите проверку.':!c.canSignMessage?'Адрес совпадает, но API подписи сообщений TIP-191 недоступен. Владение не подтверждено.':'Адрес совпадает; метод подписи TIP-191 обнаружен. Требуется проверка настоящей подписи сервером.';
 };
 keeperButton.addEventListener('click',async()=>{
   if(keeperButton.disabled)return;
   keeperButton.disabled=true;connectAddress.disabled=true;
   try{await waitKeeperTronCapabilities(window);showState(keeperTronAccountState(window));}
   catch{keeperStatus.textContent='Не удалось прочитать TRON API. Владение не подтверждено.';}
   finally{keeperButton.disabled=false;connectAddress.disabled=false;}
  });
 connectAddress.addEventListener('click',async()=>{
  if(connectAddress.disabled)return;
  connectAddress.disabled=true;keeperButton.disabled=true;
  keeperStatus.textContent='Запрашиваем только разрешение на чтение адреса TRON…';
  try{showState(await requestKeeperTronAccounts(window));}
  catch(error){keeperStatus.textContent=error.message;}
  finally{connectAddress.disabled=false;keeperButton.disabled=false;}
 });
 if(location.origin===TRON_ORIGIN&&location.pathname==='/account/wallet/'){
  const flow=byId('keeper-tron-owner-flow'),prepare=byId('keeper-tron-prepare'),details=byId('keeper-tron-details'),url=byId('keeper-tron-url'),link=byId('keeper-tron-open'),input=byId('keeper-tron-signature'),verify=byId('keeper-tron-verify');
  flow.hidden=false;
  const qrWrap=byId('keeper-tron-qr-wrap'),qr=byId('keeper-tron-qr'),qrStatus=byId('keeper-tron-qr-status');
  let pending=null,busy=false,expiryTimer;
  const lock=()=>{prepare.disabled=busy;verify.disabled=busy||!pending||!hasTronSignatureFormat(input.value);};
  const clear=()=>{clearTimeout(expiryTimer);pending=null;details.hidden=true;url.value='';link.removeAttribute('href');input.value='';qrWrap.hidden=true;qr.width=320;qrStatus.textContent='';};
  const post=async(action,data)=>{
   const response=await fetch('/api/account/tron/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error(response.status===409?'В реестре другой адрес TRON. Автоматическая замена запрещена; требуется сверка владельцем.':response.status===404?'Серверная проверка TRON не включена.':response.status===401?'Войдите в личный кабинет Chrome.':'Сервер отклонил запрос (HTTP '+response.status+').');
   return response.json();
  };
  prepare.addEventListener('click',async()=>{
   if(busy)return;clear();busy=true;lock();
   try{
    const c=await post('challenge',{address:TRON_OWNER});const expires=challengeExpiry(c.message);
    pending=c.message;const request=pending;url.value=mobileSignUrl(pending);link.href=url.value;details.hidden=false;
    keeperStatus.textContent='Запрос готов. Отсканируйте QR-код или скопируйте ссылку в Keeper; подпишите только сообщение.';
    expiryTimer=setTimeout(()=>{if(pending===request){clear();lock();keeperStatus.textContent='Срок запроса TRON истёк. Подготовьте новый запрос.';}},Math.max(0,expires*1000-Date.now()));
    try{
     const {renderTronQr}=await import('./ton-qr.mjs');
     if(pending===request){await renderTronQr(qr,url.value);if(pending===request)qrWrap.hidden=false;}
    }catch{if(pending===request)qrStatus.textContent='QR-код недоступен. Используйте прямую ссылку.';}
   }
   catch(error){clear();keeperStatus.textContent=error.message||'Запрос не создан.';}
   finally{busy=false;lock();}
  });
  input.addEventListener('input',lock);
  verify.addEventListener('click',async()=>{
   if(busy||!pending||!hasTronSignatureFormat(input.value))return;
   busy=true;lock();
   try{challengeExpiry(pending);const result=await post('verify',{address:TRON_OWNER,signature:normalizeSignature(input.value)});if(result.verified!==true||result.persisted!==true)throw Error('Подтверждение не сохранено.');clear();keeperStatus.textContent='Владение TRON подтверждено и сохранено. Платёжный модуль отдельно.';window.dispatchEvent(new Event('wallet-ownership-changed'));}
   catch(error){keeperStatus.textContent=error.message||'Владение не подтверждено.';}
   finally{busy=false;lock();}
  });
 }
}
