import {TRON_ORIGIN,readMobileChallenge,signOwnership,readableError,discoverTronProvider} from './tron-signing.mjs';
const byId=id=>document.getElementById(id);
const button=byId('tron-sign-button'),status=byId('tron-sign-status'),output=byId('tron-sign-output');
try{
 if(location.origin!==TRON_ORIGIN||location.pathname!=='/account/wallet/tron-sign.html')throw Error('Откройте официальный запрос Crypto Project 2026.');
 const message=readMobileChallenge(location.hash);
 byId('tron-sign-message').value=message;
 discoverTronProvider(window);
 status.textContent='Откройте страницу в DApp-браузере с поддержкой TRON TIP-191. Автоматическое подключение другого кошелька отключено; используйте уже разрешённый адрес и сверяйте его и подтверждайте только подпись сообщения. Поддержка Keeper зависит от версии кошелька.';
 button.disabled=false;
 button.addEventListener('click',async()=>{
  button.disabled=true;
  try{
   discoverTronProvider(window);
   output.value=await signOwnership(window,message,()=>{status.textContent='Подтвердите сообщение в кошельке.';},{allowAuthorization:false,keeperOnly:true});
   byId('tron-sign-result').hidden=false;
   status.textContent='Подпись сформирована. Владение будет подтверждено только после проверки в исходном кабинете.';
  }catch(error){status.textContent=readableError(error);button.disabled=false;}
 });
 byId('tron-sign-copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(output.value);status.textContent='Подпись скопирована. Вернитесь в исходный кабинет.';}
  catch{output.focus();output.select();status.textContent='Скопируйте выделенную подпись вручную.';}
 });
}catch(error){status.textContent=readableError(error);}
