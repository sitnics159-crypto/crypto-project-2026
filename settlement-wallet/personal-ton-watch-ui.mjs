import {friendlyAddress, prepareUsdtTransfer, assertKeeperAccount} from './personal-usdt-transfer.mjs';
// TON Proof remains separate from any owner-approved payment.
function liveKeeperBridge() {
  for (const key of ['tonkeeper', 'tonkeeperPro']) {
    try { if (typeof window[key]?.tonconnect?.connect === 'function') return {jsBridgeKey:key}; } catch {}
  }
  return null;
}
function listedKeeperBridge(wallets) {
  const candidates = wallets.filter(wallet => ['tonkeeper','tonkeeper-pro'].includes(wallet.appName) &&
    wallet.injected === true && typeof wallet.jsBridgeKey === 'string' && wallet.jsBridgeKey.length > 0);
  return candidates.find(wallet => wallet.embedded === true) || candidates[0];
}

const API='/api/account/wallet/personal-ton-proof/';
export function keeperLinks(link,payload,origin){
 const url=new URL(link);
 if(url.origin!=='https://app.tonkeeper.com'||url.pathname!=='/ton-connect'||url.hash||
    !/^[a-f0-9]{64}$/i.test(url.searchParams.get('id')||'')||url.searchParams.get('v')!=='2')throw Error('invalid_link');
 const req=JSON.parse(url.searchParams.get('r'));
 if(req.manifestUrl!==origin+'/account/wallet/personal/tonconnect-manifest.json'||!Array.isArray(req.items)||req.items.length!==2||
    !req.items.some(x=>x.name==='ton_addr'&&x.network==='-239')||!req.items.some(x=>x.name==='ton_proof'&&x.payload===payload))throw Error('invalid_link');
 return {native:'tonkeeper-tc://'+url.search,https:url.href};
}
export function keeperProof(wallet,payload){
 const item=wallet?.connectItems?.tonProof?.proof;
 if(wallet?.account?.chain!=='-239'||!/^0:[a-f0-9]{64}$/.test(wallet?.account?.address||'')||item?.payload!==payload)return null;
 return {address:wallet.account.address,network:'-239',proof:item};
}
async function post(path,body){
 const c=new AbortController(), timer=setTimeout(()=>c.abort(),45000);
 try{
  const r=await fetch(API+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:c.signal});
  if(r.status===401)throw Error('session');
  if(!r.ok)throw Error('rejected');
  return await r.json();
 }finally{clearTimeout(timer);}
}
function deadline(p,label,ms=8000){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms);})]).finally(()=>clearTimeout(timer));}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
if(typeof document!=='undefined'){
 const get=id=>document.getElementById('personal-ton-watch-'+id);
 const start=get('start'),cancel=get('cancel'),open=get('open'),fallback=get('fallback'),status=get('status');
 if(start&&cancel&&open&&fallback&&status){
  let ui=null,attempt=null,init=null,verifiedOwner=null,paymentBusy=false,prepared=null;
  const payment=document.getElementById('personal-usdt-payment');
  const field=id=>document.getElementById('personal-usdt-'+id);
  const payStatus=field('status'),preview=field('preview'),send=field('send'),receive=field('receive'),connect=field('connect'),connection=field('connection');
  const paymentReport=message=>{if(payStatus)payStatus.textContent=message;};
  const invalidate=()=>{prepared=null;if(send)send.disabled=true;};
  const connectionReport=message=>{if(connection)connection.textContent=message;};
  const connectedToOwner=wallet=>{try{assertKeeperAccount(wallet,verifiedOwner);return true;}catch{return false;}};
  function showConnection(wallet){
   if(!payment||!verifiedOwner)return;
   if(connectedToOwner(wallet)){
    connectionReport('Tonkeeper подключён к подтверждённому USDT-адресу. Повторная подпись не требуется.');
   }else{
    invalidate();
    connectionReport(wallet?'Подключён другой аккаунт или сеть. В Tonkeeper выберите адрес '+friendlyAddress(verifiedOwner,false)+' и подключите его для переводов. Сохранённая подпись не изменена.':'Подключите Tonkeeper для переводов. Сохранённая цифровая подпись уже действует.');
   }
  }
  const enableOwner=address=>{
   verifiedOwner=address;
   if(receive)receive.value=friendlyAddress(address,false);
   if(preview)preview.disabled=false;
   if(connect)connect.disabled=false;
   if(connection)showConnection(ui?.connector.wallet);
  };
  if(payment&&payment.dataset.verified==='true'&&/^0:[a-f0-9]{64}$/.test(payment.dataset.owner||''))enableOwner(payment.dataset.owner);
  async function getUI(){
   if(!init)init=(async()=>{
    for(let i=0;i<50&&!window.TON_CONNECT_UI?.TonConnectUI;i++)await wait(100);
    if(!window.TON_CONNECT_UI?.TonConnectUI)throw Error('sdk');
    ui=new window.TON_CONNECT_UI.TonConnectUI({manifestUrl:location.origin+'/account/wallet/personal/tonconnect-manifest.json',analytics:{enabled:false}});
    ui.setConnectionNetwork('-239');
    await deadline(ui.connectionRestored,'RESTORE_TIMEOUT');
    if(payment&&ui.connector.onStatusChange)ui.connector.onStatusChange(wallet=>{if(!attempt)showConnection(wallet);});
    return ui;
   })().catch(e=>{init=null;ui=null;throw e;});
   return init;
  }
  if(payment){
   connect?.addEventListener('click',async()=>{
    if(paymentBusy||attempt||!verifiedOwner)return;
    invalidate();paymentBusy=true;connect.disabled=true;preview.disabled=true;start.disabled=true;
    try{
     const instance=await getUI();instance.connector.unPauseConnection();
     if(connectedToOwner(instance.connector.wallet)){showConnection(instance.connector.wallet);return;}
     // Only the old local TonConnect session can be disconnected by this explicit click.
     // The persisted TON Proof and configured address are never modified.
     if(instance.connector.wallet)await deadline(instance.connector.disconnect(),'DISCONNECT_TIMEOUT');
     instance.setConnectRequestParameters(null);
     connectionReport('В Tonkeeper выберите подтверждённый адрес '+friendlyAddress(verifiedOwner,false)+' и разрешите подключение. Повторная цифровая подпись не запрашивается.');
     await instance.openSingleWalletModal('tonkeeper');
     if(instance.connector.wallet)showConnection(instance.connector.wallet);
    }catch{connectionReport('Не удалось подключить Tonkeeper. Сохранённая цифровая подпись не изменена. Повторите подключение.');}
    finally{paymentBusy=false;connect.disabled=false;preview.disabled=false;start.disabled=false;}
   });
   for(const id of ['recipient','amount','memo'])field(id).addEventListener('input',invalidate);
   preview.addEventListener('click',async()=>{
    if(paymentBusy||attempt||!verifiedOwner)return;
    invalidate();paymentBusy=true;preview.disabled=true;start.disabled=true;
    const recipient=field('recipient').value.trim(),amount=field('amount').value.trim(),memo=field('memo').value;
    try{
     const instance=await getUI();instance.connector.unPauseConnection();
     try{assertKeeperAccount(instance.connector.wallet,verifiedOwner);}
     catch{showConnection(instance.connector.wallet);paymentReport('Используйте кнопку «Подключить Tonkeeper для переводов». Повторная цифровая подпись не требуется.');return;}
     paymentReport('Проверяем баланс USDT и TON, контракт и адрес…');
     const tx=await prepareUsdtTransfer({sender:verifiedOwner,address:recipient,amount,memo});
     assertKeeperAccount(instance.connector.wallet,verifiedOwner);
     if(recipient!==field('recipient').value.trim()||amount!==field('amount').value.trim()||memo!==field('memo').value)throw Error('changed');
     prepared={tx,recipient,amount,memo,owner:verifiedOwner};
     paymentReport('К отправке: '+amount+' USDT (TON Mainnet) → '+recipient+'. '+(memo?'Комментарий: '+memo+'. ':'')+'Прикреплено 0.1 TON на исполнение (не точная комиссия). Проверьте окончательную комиссию в Tonkeeper.');
     send.disabled=false;
    }catch(e){paymentReport('Отправка не подготовлена: '+({insufficient_usdt:'недостаточно USDT',insufficient_ton:'недостаточно TON на исполнение',invalid_recipient:'неверный адрес TON Mainnet',invalid_amount:'сумма должна быть положительной, до 6 знаков после точки',memo_too_long:'комментарий длиннее 24 байт',same_address:'адрес отправителя и получателя совпадают'}[e?.message]||'проверка сети, контракта или адреса не пройдена')+'.');}
    finally{paymentBusy=false;preview.disabled=false;start.disabled=false;}
   });
   send.addEventListener('click',async()=>{
    if(paymentBusy||attempt||!prepared)return;
    const p=prepared;invalidate();
    if(Date.now()/1000>=p.tx.validUntil||p.recipient!==field('recipient').value.trim()||p.amount!==field('amount').value.trim()||p.memo!==field('memo').value||p.owner!==verifiedOwner){paymentReport('Запрос изменён или истёк. Подготовьте перевод заново.');return;}
    paymentBusy=true;preview.disabled=true;start.disabled=true;
    try{
     assertKeeperAccount(ui?.connector.wallet,p.owner);
     paymentReport('Подтвердите сумму, получателя и комиссию непосредственно в Tonkeeper.');
     const result=await ui.sendTransaction(p.tx);
     paymentReport(result?.boc?'Tonkeeper вернул подписанное сообщение. Зачисление в сети ещё не проверено. Проверьте историю Tonkeeper перед повтором.':'Результат неизвестен. Проверьте историю Tonkeeper перед повтором.');
    }catch{paymentReport('Запрос отменён или результат неизвестен. Проверьте историю Tonkeeper перед повтором.');}
    finally{paymentBusy=false;preview.disabled=false;start.disabled=false;}
   });
  }
  const report=message=>{status.textContent=status.dataset.proofPersisted==='true'?'Цифровая подпись TON Proof подтверждена и сохранена. Повторная проверка: '+message:message;};
  const hideLinks=()=>{for(const a of [open,fallback]){a.hidden=true;a.removeAttribute('href');}};
  const finish=(a,message)=>{
   if(attempt!==a)return;
   attempt=null;clearTimeout(a.timer);hideLinks();cancel.hidden=true;start.disabled=false;
   try{a.unsubscribe?.();}catch{}
   report(message);
   if(payment&&verifiedOwner)showConnection(ui?.connector.wallet);
  };
  const verify=async wallet=>{
   const a=attempt;if(!a||!a.payload||a.verifying)return;
   const proof=keeperProof(wallet,a.payload);
   if(!proof){
    if(wallet)report('Tonkeeper подключён, но свежая подпись TON Proof не получена. Подтвердите запрос в Tonkeeper или отмените его и повторите подключение.');
    return;
   }
   if(Date.now()>=a.expiresAt){finish(a,'Срок запроса истёк. Начните новый запрос.');return; }
   a.verifying=true;hideLinks();cancel.hidden=true;report('Проверяем подпись и адрес на сервере…');
   try{
    const result=await post('verify',proof);
    if(attempt!==a)return;
    if(result.ownershipVerified!==true||result.financialActivation!==false||typeof result.persisted!=='boolean'||result.scope!=='personal_watch_signature_only')throw Error('rejected');
    if(payment)enableOwner(proof.address);
    finish(a,result.persisted?'Цифровая подпись TON Proof подтверждена и сохранена.':'Цифровая подпись TON Proof подтверждена для текущей сессии.');
    if(result.persisted){status.dataset.proofPersisted='true';status.textContent='Цифровая подпись TON Proof подтверждена и сохранена.';}
    const state=document.getElementById('personal-state-USDT')||document.getElementById('personal-state-TON');if(state)state.textContent=result.persisted?'TON Proof · владение подтверждено':'TON Proof подтверждён для текущей сессии';
    start.textContent='Повторить цифровую подпись TON Proof';
   }catch{finish(a,'Сервер не подтвердил подпись. Фактический публичный адрес Tonkeeper: '+proof.address+'. Сопоставьте его с настроенным адресом. Перевод не подготовлен.');}
  };
  function recover(){if(attempt&&ui){try{ui.connector.unPauseConnection();void verify(ui.connector.wallet);}catch{}}}
  window.addEventListener('pageshow',recover);window.addEventListener('focus',recover);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)recover();});
  cancel.addEventListener('click',()=>{if(attempt&&!attempt.verifying)finish(attempt,'Запрос отменён.');});
  for(const a of [open,fallback])a.addEventListener('click',e=>{if(!attempt||Date.now()>=attempt.expiresAt){e.preventDefault();if(attempt)finish(attempt,'Срок запроса истёк.');}else recover();});
  start.addEventListener('click',async()=>{
   if(paymentBusy)return;invalidate();if(attempt){if(attempt.verifying)return;finish(attempt,'Предыдущий запрос отменён.');}
   const a={payload:null,expiresAt:0,verifying:false};attempt=a;start.disabled=true;cancel.hidden=false;
   a.timer=setTimeout(()=>finish(a,'Срок ожидания истёк. Начните новый запрос.'),300000);
   let stage='SDK';
   try{
    report('Подготавливаем TON Connect…');
    await getUI();
    if(attempt!==a)return;
    stage='восстановление соединения';
    if(ui.connector.wallet){ui.connector.unPauseConnection();await deadline(ui.connector.disconnect(),'DISCONNECT_TIMEOUT');}
    if(attempt!==a)return;
    stage='серверный запрос TON Proof';
    const challenge=await post('challenge',{});
    if(attempt!==a)return;
    if(!/^435032303237544f[a-f0-9]{48}$/.test(challenge.payload)||!Number.isSafeInteger(challenge.expiresAt)||challenge.expiresAt*1000<=Date.now())throw Error('challenge');
    a.payload=challenge.payload;a.expiresAt=challenge.expiresAt*1000;
    stage='подключение Tonkeeper';
    a.unsubscribe=ui.connector.onStatusChange(wallet=>{if(attempt===a&&wallet)void verify(wallet);},()=>finish(a,'Tonkeeper отменил или не завершил подключение. Повторите попытку.'));
    ui.setConnectRequestParameters({state:'ready',value:{tonProof:a.payload}});
    ui.connector.unPauseConnection();
    report('Сканируйте QR Tonkeeper и подтвердите только TON Proof.');
    await ui.openSingleWalletModal('tonkeeper');
    if(attempt===a)void verify(ui.connector.wallet);
   }catch(e){finish(a,e?.message==='session'?'Войдите в кабинет через Google в Chrome.':'Не удалось подготовить TON Connect. Этап: '+stage+'. Повторите попытку.');}
  });
 }
}

