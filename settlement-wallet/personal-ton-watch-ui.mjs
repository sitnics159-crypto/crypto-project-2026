// Desktop TON Connect is signature-only, using the same pinned SDK and Keeper bridge as 2026.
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
  let ui=null,attempt=null;
  const report=message=>{status.textContent=message;};
  const hideLinks=()=>{for(const a of [open,fallback]){a.hidden=true;a.removeAttribute('href');}};
  const finish=(a,message)=>{
   if(attempt!==a)return;
   attempt=null;clearTimeout(a.timer);hideLinks();cancel.hidden=true;start.disabled=false;
   try{a.unsubscribe?.();ui?.connector.pauseConnection();}catch{}
   report(message);
  };
  const verify=async wallet=>{
   const a=attempt;if(!a||!a.payload||a.verifying)return;
   const proof=keeperProof(wallet,a.payload);
   if(!proof)return;
   if(Date.now()>=a.expiresAt){finish(a,'Срок запроса истёк. Начните новый запрос.');return; }
   a.verifying=true;hideLinks();cancel.hidden=true;report('Проверяем подпись и адрес на сервере…');
   try{
    const result=await post('verify',proof);
    if(attempt!==a)return;
    if(result.ownershipVerified!==true||result.financialActivation!==false||result.persisted!==false||result.scope!=='personal_watch_signature_only')throw Error('rejected');
    finish(a,'Владение TON подтверждено для текущей сессии. Переводы отключены.');
    const state=document.getElementById('personal-state-TON');if(state)state.textContent='TON Proof подтверждён для текущей сессии';
    start.textContent='Повторить проверку TON';
   }catch{finish(a,'Сервер не подтвердил подпись настроенного адреса. Проверьте выбранный TON-кошелёк и повторите попытку.');}
  };
  function recover(){if(attempt&&ui){try{ui.connector.unPauseConnection();void verify(ui.connector.wallet);}catch{}}}
  window.addEventListener('pageshow',recover);window.addEventListener('focus',recover);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)recover();});
  cancel.addEventListener('click',()=>{if(attempt&&!attempt.verifying)finish(attempt,'Запрос отменён.');});
  for(const a of [open,fallback])a.addEventListener('click',e=>{if(!attempt||Date.now()>=attempt.expiresAt){e.preventDefault();if(attempt)finish(attempt,'Срок запроса истёк.');}else recover();});
  start.addEventListener('click',async()=>{
   if(attempt){if(attempt.verifying)return;finish(attempt,'Предыдущий запрос отменён.');}
   const a={payload:null,expiresAt:0,verifying:false};attempt=a;start.disabled=true;cancel.hidden=false;
   a.timer=setTimeout(()=>finish(a,'Срок ожидания истёк. Начните новый запрос.'),300000);
   let stage='SDK';
   try{
    report('Подготавливаем TON Connect…');
    for(let i=0;i<50&&!window.TON_CONNECT_UI?.TonConnectUI;i++)await wait(100);
    if(attempt!==a)return;
    if(!window.TON_CONNECT_UI?.TonConnectUI)throw Error('sdk');
    stage='инициализация SDK';
    if(!ui){
     ui=new window.TON_CONNECT_UI.TonConnectUI({manifestUrl:location.origin+'/account/wallet/personal/tonconnect-manifest.json',analytics:{enabled:false}});
     ui.setConnectionNetwork('-239');
     await deadline(ui.connectionRestored,'RESTORE_TIMEOUT');
    }
    if(attempt!==a)return;
    stage='восстановление соединения';
    if(ui.connector.wallet){ui.connector.unPauseConnection();await deadline(ui.connector.disconnect(),'DISCONNECT_TIMEOUT');}
    if(attempt!==a)return;
    stage='расширение Tonkeeper';
    report('Ищем расширение Tonkeeper в Chrome…');
    let keeper=liveKeeperBridge();
    if(!keeper){
     let timer;
     const wallets=await Promise.race([ui.getWallets(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('registry_timeout')),8000);})]).catch(()=>[]).finally(()=>clearTimeout(timer));
     keeper=liveKeeperBridge()||listedKeeperBridge(wallets);
    }
    if(attempt!==a)return;
    const key=keeper?.jsBridgeKey;
    if(!key){finish(a,'Расширение Tonkeeper не обнаружено в Chrome. Откройте кошелёк в Chrome с активным расширением Tonkeeper.');return;}
    stage='серверный запрос TON Proof';
    const challenge=await post('challenge',{});
    if(attempt!==a)return;
    if(!/^435032303237544f[a-f0-9]{48}$/.test(challenge.payload)||!Number.isSafeInteger(challenge.expiresAt)||challenge.expiresAt*1000<=Date.now())throw Error('challenge');
    a.payload=challenge.payload;a.expiresAt=challenge.expiresAt*1000;
    stage='подключение Tonkeeper';
    a.unsubscribe=ui.connector.onStatusChange(wallet=>{if(attempt===a&&wallet)void verify(wallet);},()=>finish(a,'Tonkeeper отменил или не завершил подключение. Повторите попытку.'));
    report('Подтвердите только TON Proof в расширении Tonkeeper на компьютере.');
    ui.connector.unPauseConnection();
    await Promise.resolve(ui.connector.connect({jsBridgeKey:key},{tonProof:a.payload}));
    if(attempt===a)void verify(ui.connector.wallet);
    if(attempt===a&&!a.verifying){start.disabled=false;report('Запрос передан расширению Tonkeeper. Ожидаем подтверждение TON Proof.');}
   }catch(e){finish(a,e?.message==='session'?'Войдите в кабинет через Google в Chrome.':'Не удалось подготовить TON Connect. Этап: '+stage+'. Повторите попытку.');}
  });
 }
}
