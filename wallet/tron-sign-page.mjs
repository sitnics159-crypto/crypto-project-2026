import {TRON_ORIGIN,readMobileChallenge,challengeExpiry,signOwnership,readableError,discoverTronProvider} from './tron-signing.mjs';
const byId=id=>document.getElementById(id);
const button=byId('tron-sign-button'),status=byId('tron-sign-status'),output=byId('tron-sign-output'),load=byId('tron-sign-load'),codeInput=byId('tron-sign-code'),send=byId('tron-sign-send'),result=byId('tron-sign-result');
let message=null,code=null;
const reset=()=>{message=null;code=null;button.disabled=true;result.hidden=true;send.hidden=true;output.value='';byId('tron-sign-message').value='';};
const ready=(value,requestCode=null)=>{challengeExpiry(value);message=value;code=requestCode;byId('tron-sign-message').value=message;button.disabled=false;status.textContent='Запрос готов. Подтвердите только сообщение в Keeper. Совместимость TIP-191 зависит от версии кошелька.';};
async function exchange(input){
 const response=await fetch('/api/account/tron/handoff',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Код не найден или срок запроса истёк. Создайте новый запрос в кабинете.');
 return response.json();
}
try{
 if(location.origin!==TRON_ORIGIN||location.pathname!=='/account/wallet/tron-sign.html')throw Error('Откройте официальный запрос Crypto Project 2026.');
 discoverTronProvider(window);
 if(location.hash){try{ready(readMobileChallenge(location.hash));}catch(error){status.textContent=readableError(error);}}
 else status.textContent='Введите код свежего запроса из личного кабинета. QR и копирование ссылки не нужны.';
 load.addEventListener('click',async()=>{
  reset();const typed=codeInput.value.replace(/\s/g,'').toLowerCase();
  if(!/^[0-9a-f]{16}$/.test(typed)){status.textContent='Введите 16 символов кода из кабинета.';return;}
  load.disabled=true;codeInput.disabled=true;
  try{const response=await exchange({code:typed});ready(response.message,typed);}
  catch(error){status.textContent=readableError(error);}
  finally{load.disabled=false;codeInput.disabled=false;}
 });
 button.addEventListener('click',async()=>{
  if(!message)return;
  button.disabled=true;load.disabled=true;codeInput.disabled=true;
  try{
   discoverTronProvider(window);
   output.value=await signOwnership(window,message,()=>{status.textContent='Подтвердите сообщение в кошельке.';},{allowAuthorization:false,keeperOnly:true});
   result.hidden=false;send.hidden=!code;
   status.textContent=code?'Подпись сформирована. Нажмите «Отправить подпись по коду».':'Подпись сформирована. Владение будет подтверждено только после проверки в исходном кабинете.';
  }catch(error){status.textContent=readableError(error);button.disabled=false;}
  finally{load.disabled=false;codeInput.disabled=false;}
 });
 send.addEventListener('click',async()=>{
  if(!code||!message)return;
  send.disabled=true;load.disabled=true;codeInput.disabled=true;
  try{challengeExpiry(message);const response=await exchange({code,signature:output.value});if(response.received!==true)throw Error('Подпись не получена.');status.textContent='Подпись доставлена, но ещё не проверена. Вернитесь в исходный кабинет и нажмите «Проверить подпись, полученную по коду».';}
  catch(error){status.textContent=readableError(error);}
  finally{send.disabled=false;load.disabled=false;codeInput.disabled=false;}
 });
 byId('tron-sign-copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(output.value);status.textContent='Подпись скопирована. Вернитесь в исходный кабинет.';}
  catch{output.focus();output.select();status.textContent='Скопируйте выделенную подпись вручную.';}
 });
}catch(error){status.textContent=readableError(error);}
