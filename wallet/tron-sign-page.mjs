import {TRON_ORIGIN,readMobileChallenge,challengeExpiry,handoffCode,signOwnership,readableError,discoverTronProvider,waitKeeperTronCapabilities,keeperTronReadiness,keeperTronReadinessMessage} from './tron-signing.mjs';
const byId=id=>document.getElementById(id);
const button=byId('tron-sign-button'),status=byId('tron-sign-status'),output=byId('tron-sign-output'),load=byId('tron-sign-load'),codeInput=byId('tron-sign-code'),send=byId('tron-sign-send'),result=byId('tron-sign-result');
const probe=byId('tron-sign-probe'),probeStatus=byId('tron-sign-probe-status');
let message=null,code=null;
const reset=()=>{message=null;code=null;button.disabled=true;result.hidden=true;send.hidden=true;send.disabled=false;output.value='';byId('tron-sign-message').value='';};
const ready=(value,requestCode=null)=>{challengeExpiry(value);message=value;code=requestCode;byId('tron-sign-message').value=message;button.disabled=false;status.textContent='Запрос готов. Подтвердите только сообщение в Keeper: после подписи оно будет автоматически отправлено в исходный кабинет. Совместимость TIP-191 зависит от версии кошелька.';};
async function exchange(input){
 const response=await fetch('/api/account/tron/handoff',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(response.status===404?'Код не найден или срок запроса истёк. Создайте новый запрос в кабинете.':'Сервер отклонил запрос (HTTP '+response.status+').');
 return response.json();
}
async function deliverSignature(){
 if(send.disabled||send.hidden||!code||!message||!output.value)return;
 send.disabled=true;load.disabled=true;codeInput.disabled=true;
 try{
  challengeExpiry(message);
  const response=await exchange({code,signature:output.value});
  if(response.received!==true)throw Error('Подпись не получена.');
  send.hidden=true;
  status.textContent='Подпись доставлена, но ещё не проверена. Вернитесь в исходный кабинет и нажмите «Проверить подпись, полученную по коду».';
 }catch(error){
  send.hidden=false;
  status.textContent='Подпись сформирована, но не доставлена. '+readableError(error)+' Повторите отправку или скопируйте подпись.';
 }finally{send.disabled=false;load.disabled=false;codeInput.disabled=false;}
}
try{
 if(location.origin!==TRON_ORIGIN||location.pathname!=='/account/wallet/tron-sign.html')throw Error('Откройте официальный запрос Crypto Project 2026.');
 discoverTronProvider(window);
 probe.addEventListener('click',async()=>{
  if(probe.disabled)return;
  probe.disabled=true;probeStatus.textContent='Проверяем доступность TRON API без подписи…';
  try{await waitKeeperTronCapabilities(window);probeStatus.textContent=keeperTronReadinessMessage(keeperTronReadiness(window));}
  catch{probeStatus.textContent='Не удалось проверить TRON API Keeper.';}
  finally{probe.disabled=false;}
 });
 if(location.hash){
  // Full direct URL is sufficient: recover its code rather than requiring typing.
  try{
   const linked=readMobileChallenge(location.hash),linkedCode=handoffCode(linked);
   codeInput.value=linkedCode;load.disabled=true;codeInput.disabled=true;
   status.textContent='Проверяем одноразовый запрос на сервере…';
   exchange({code:linkedCode}).then(response=>{
    if(response.message!==linked)throw Error('Запрос не совпадает с исходной ссылкой.');
    ready(linked,linkedCode);
   }).catch(error=>{status.textContent=readableError(error);}).finally(()=>{load.disabled=false;codeInput.disabled=false;});
  }catch(error){status.textContent=readableError(error);}
 }
 else status.textContent='Введите код свежего запроса из личного кабинета. QR и копирование ссылки не нужны.';
 codeInput.addEventListener('input',()=>{
  reset();
  status.textContent='Код изменён. Загрузите запрос заново.';
 });
 load.addEventListener('click',async()=>{
  reset();
  const typed=codeInput.value.replace(/\s/g,'').toLowerCase();
  if(!/^[0-9a-f]{16}$/.test(typed)){status.textContent='Введите 16 символов кода из кабинета.';return;}
  load.disabled=true;codeInput.disabled=true;button.disabled=true;
  try{const response=await exchange({code:typed});if(handoffCode(response.message)!==typed)throw Error('Запрос не совпадает с введённым кодом.');ready(response.message,typed);}
  catch(error){status.textContent=readableError(error);}
  finally{load.disabled=false;codeInput.disabled=false;button.disabled=!message||Boolean(output.value);}
 });
 button.addEventListener('click',async()=>{
  if(!message)return;
  button.disabled=true;load.disabled=true;codeInput.disabled=true;
  try{
   discoverTronProvider(window);
   const readiness=keeperTronReadiness(window);
   if(readiness!=='ready')throw Error(keeperTronReadinessMessage(readiness));
   output.value=await signOwnership(window,message,()=>{status.textContent='Подтвердите сообщение в кошельке.';},{allowAuthorization:false,keeperOnly:true});
   result.hidden=false;send.hidden=!code;
   if(code){status.textContent='Подпись сформирована. Отправляем в исходный кабинет…';await deliverSignature();}
   else status.textContent='Подпись сформирована. Владение будет подтверждено только после проверки в исходном кабинете.';
  }catch(error){status.textContent=readableError(error);button.disabled=false;}
  finally{load.disabled=false;codeInput.disabled=false;}
 });
 send.addEventListener('click',deliverSignature);
 byId('tron-sign-copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(output.value);status.textContent='Подпись скопирована. Вернитесь в исходный кабинет.';}
  catch{output.focus();output.select();status.textContent='Скопируйте выделенную подпись вручную.';}
 });
}catch(error){status.textContent=readableError(error);}
