import {TRON_OWNER,TRON_ORIGIN,challengeExpiry,mobileSignUrl,tronLinkDeepLink,normalizeSignature,hasTronSignatureFormat,signOwnership,authorizedTronWeb,authorizedBybitTron,signBybitOwnership,readableError} from './tron-signing.mjs';
const button=document.getElementById('connect-tron');
const status=document.getElementById('tron-owner-status');
async function post(action,data){
 const response=await fetch('/api/account/tron/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
 if(!response.ok){
  if(response.status===401)throw Error('Войдите в личный кабинет Google и повторите.');
  if(response.status===403)throw Error(action==='verify'?'Подпись не подтверждена. Проверьте адрес и срок запроса.':'Доступ к подтверждению разрешён только владельцу.');
  if(response.status===404)throw Error('Серверное подтверждение TRON пока не включено.');
  throw Error('Сервер отклонил запрос (HTTP '+response.status+').');
 }
 return response.json();
}
const issue=async()=>{const challenge=await post('challenge',{address:TRON_OWNER});challengeExpiry(challenge.message);return challenge.message;};
const verify=async signature=>{
 const result=await post('verify',{address:TRON_OWNER,signature:normalizeSignature(signature)});
 if(result.verified!==true||result.persisted!==true)throw Error('Подтверждение не сохранено.');
 status.textContent='Владение TRON подтверждено и сохранено. Финансовая регистрация не активирована.';
 window.dispatchEvent(new Event('wallet-ownership-changed'));
};
if(button&&status){
 if(location.origin!==TRON_ORIGIN||location.pathname!=='/account/wallet/')button.disabled=true;
 else{
  const bybit=document.getElementById('bybit-tron');
  bybit.disabled=false;
  const mobile=document.getElementById('tron-mobile');
  const prepare=document.getElementById('tron-mobile-prepare');
  const link=document.getElementById('tron-mobile-open');
  const url=document.getElementById('tron-mobile-url');
  const input=document.getElementById('tron-mobile-signature');
  const submit=document.getElementById('tron-mobile-verify');
  const details=document.getElementById('tron-mobile-details');
  let pending=null,busy=false;
  const lock=value=>{busy=value;button.disabled=value;bybit.disabled=value;prepare.disabled=value;submit.disabled=value||!pending||!hasTronSignatureFormat(input.value);};
  const clear=()=>{pending=null;input.value='';url.value='';link.removeAttribute('href');details.hidden=true;};
  mobile.hidden=false;
  button.addEventListener('click',async()=>{
   if(busy)return;
   clear();lock(true);
   try{
    await authorizedTronWeb(window);
    const message=await issue();
    const signature=await signOwnership(window,message,()=>{status.textContent='Подтвердите подпись сообщения в кошельке. Перевод не требуется.';});
    await verify(signature);
   }catch(error){status.textContent=readableError(error);}
   finally{lock(false);}
  });
  bybit.addEventListener('click',async()=>{
   if(busy)return;
   clear();lock(true);
   try{
    const provider=await authorizedBybitTron(window);
    const message=await issue();
    const signature=await signBybitOwnership(provider,message,()=>{status.textContent='Подтвердите только подпись сообщения в Bybit Wallet. Перевод не требуется.';});
    await verify(signature);
   }catch(error){status.textContent=readableError(error);}
   finally{lock(false);}
  });
  prepare.addEventListener('click',async()=>{
   if(busy)return;
   clear();lock(true);
   try{
    pending=await issue();
    url.value=mobileSignUrl(pending);
    link.href=tronLinkDeepLink(url.value);
    details.hidden=false;
    status.textContent='Запрос готов на 5 минут. Откройте TronLink, подпишите сообщение и вернитесь сюда с подписью.';
   }catch(error){clear();status.textContent=readableError(error);}
   finally{lock(false);}
  });
  input.addEventListener('input',()=>{
   if(busy||!pending)return;
   const valid=hasTronSignatureFormat(input.value);
   submit.disabled=!valid;
   status.textContent=valid?'Формат подписи принят. Нажмите «Проверить и сохранить подпись TRON». Владение пока не подтверждено.':input.value.trim()?'Вставьте только цифровую подпись из кошелька: 130 шестнадцатеричных символов (с необязательным 0x), не адрес или ссылку.':'Подпись ещё не получена. Подпишите сообщение в кошельке и вставьте результат сюда.';
  });
  submit.addEventListener('click',async()=>{
   if(busy||!pending||!hasTronSignatureFormat(input.value))return;
   lock(true);
   try{challengeExpiry(pending);await verify(input.value);clear();}
   catch(error){status.textContent=readableError(error);}
   finally{lock(false);}
  });
 }
}
