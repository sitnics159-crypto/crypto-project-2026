import {TRON_OWNER,TRON_ORIGIN,challengeExpiry,handoffCode,mobileSignUrl,hasTronSignatureFormat,normalizeSignature} from './tron-signing.mjs';
const byId=id=>document.getElementById(id);
// Keeper's TRON-specific provider API is not documented/verified. The public
// preview must not discover, read, or invoke any injected TRON provider.
const keeperStatus=byId('tron-owner-status');
if(keeperStatus){
 byId('tron-keeper-address').textContent=TRON_OWNER;
 if(location.origin===TRON_ORIGIN&&location.pathname==='/account/wallet/'){
  const flow=byId('keeper-tron-owner-flow'),prepare=byId('keeper-tron-prepare'),details=byId('keeper-tron-details'),url=byId('keeper-tron-url'),link=byId('keeper-tron-open'),input=byId('keeper-tron-signature'),verify=byId('keeper-tron-verify');
  flow.hidden=false;
  keeperStatus.textContent='Диагностическая проверка TRON: подготовьте одноразовый запрос. Совместимость кошелька ещё не подтверждена.';
  const qrWrap=byId('keeper-tron-qr-wrap'),qr=byId('keeper-tron-qr'),qrStatus=byId('keeper-tron-qr-status');
  const codeLabel=byId('keeper-tron-code'),receive=byId('keeper-tron-receive');
  let pending=null,code=null,busy=false,expiryTimer;
  const lock=()=>{prepare.disabled=busy;receive.disabled=busy||!pending||!code;verify.disabled=busy||!pending||!hasTronSignatureFormat(input.value);};
  const clear=()=>{clearTimeout(expiryTimer);pending=null;code=null;codeLabel.textContent='';details.hidden=true;url.value='';link.removeAttribute('href');input.value='';qrWrap.hidden=true;qr.width=320;qrStatus.textContent='';};
  const post=async(action,data)=>{
   const response=await fetch('/api/account/tron/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error(response.status===409?(action==='verify'&&data.code?'Подпись ещё не получена или в реестре конфликт адресов. Проверьте статус на телефоне.':'В реестре другой адрес TRON. Автоматическая замена запрещена; требуется сверка владельцем.'):response.status===404?'Серверная проверка TRON не включена.':response.status===401?'Войдите в личный кабинет Chrome.':'Сервер отклонил запрос (HTTP '+response.status+').');
   return response.json();
  };
  prepare.addEventListener('click',async()=>{
   if(busy)return;clear();busy=true;lock();
   try{
    const c=await post('challenge',{address:TRON_OWNER});const expires=challengeExpiry(c.message);
    if(typeof c.code!=='string'||c.code!==handoffCode(c.message))throw Error('Сервер не предоставил код запроса.');
    code=c.code;codeLabel.textContent=code.match(/.{4}/g).join(' ');pending=c.message;const request=pending;url.value=mobileSignUrl(pending);link.href=url.value;details.hidden=false;
    keeperStatus.textContent='Запрос готов. На компьютере нажмите «Открыть запрос» — код автоматически загрузится. Для другого устройства можно ввести код вручную.';
    expiryTimer=setTimeout(()=>{if(pending===request){clear();lock();keeperStatus.textContent='Срок запроса TRON истёк. Подготовьте новый запрос.';}},Math.max(0,expires*1000-Date.now()));
    try{
     const {renderTronQr}=await import('./ton-qr.mjs');
     if(pending===request){await renderTronQr(qr,url.value);if(pending===request)qrWrap.hidden=false;}
    }catch{if(pending===request)qrStatus.textContent='QR-код недоступен. Используйте прямую ссылку.';}
   }
   catch(error){clear();keeperStatus.textContent=error.message||'Запрос не создан.';}
   finally{busy=false;lock();}
  });
  receive.addEventListener('click',async()=>{
   if(busy||!pending||!code)return;
   busy=true;lock();
   try{challengeExpiry(pending);const result=await post('verify',{address:TRON_OWNER,code});if(result.verified!==true||result.persisted!==true)throw Error('Подтверждение не сохранено.');clear();keeperStatus.textContent='Владение TRON подтверждено и сохранено. Платёжный модуль отдельно.';window.dispatchEvent(new Event('wallet-ownership-changed'));}
   catch(error){keeperStatus.textContent=error.message||'Владение не подтверждено.';}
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
