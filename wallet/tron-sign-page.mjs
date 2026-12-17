import {TRON_ORIGIN,readMobileChallenge,challengeExpiry,signOwnership,readableError,keeperTronAccountState,requestKeeperTronAccounts,waitKeeperTronCapabilities} from './tron-signing.mjs';
const byId=id=>document.getElementById(id);
const button=byId('tron-sign-button'),connect=byId('tron-sign-connect'),status=byId('tron-sign-status'),output=byId('tron-sign-output');
try{
 if(location.origin!==TRON_ORIGIN||location.pathname!=='/account/wallet/tron-sign.html')throw Error('Откройте официальный запрос Crypto Project 2026.');
 const message=readMobileChallenge(location.hash);
 byId('tron-sign-message').value=message;
 const show=()=>{
  challengeExpiry(message);
  const c=keeperTronAccountState(window);
  button.disabled=!(c.hasAddress&&c.addressMatches&&c.canSignMessage);
  connect.disabled=false;
  status.textContent=!c.detected?'Keeper TRON API не идентифицирован. Откройте ссылку вручную в DApp-браузере Keeper. Другие кошельки не будут открыты.':!c.hasAddress?'Разрешите чтение адреса в Keeper; подпись запрашивается отдельно.':!c.addressMatches?'В Keeper выбран другой адрес TRON. Выберите указанный в сообщении адрес.':!c.canSignMessage?'Keeper не предоставил signMessageV2 (TIP-191). Не создавайте перевод.':'Адрес совпадает. Подтвердите только подпись одноразового сообщения.';
 };
 const fail=error=>{status.textContent=readableError(error);button.disabled=true;connect.disabled=false;};
 status.textContent='Проверяем Keeper TRON API…';
 void waitKeeperTronCapabilities(window).then(show).catch(fail);
 connect.addEventListener('click',async()=>{
  connect.disabled=true;button.disabled=true;
  try{challengeExpiry(message);await requestKeeperTronAccounts(window);show();}
  catch(error){fail(error);}
 });
 button.addEventListener('click',async()=>{
  button.disabled=true;connect.disabled=true;
  try{
   output.value=await signOwnership(window,message,()=>{status.textContent='Подтвердите сообщение в Keeper.';},{keeperOnly:true});
   byId('tron-sign-result').hidden=false;
   status.textContent='Подпись сформирована. Владение будет подтверждено только после проверки в исходном кабинете.';
  }catch(error){fail(error);}
 });
 byId('tron-sign-copy').addEventListener('click',async()=>{
  try{challengeExpiry(message);await navigator.clipboard.writeText(output.value);status.textContent='Подпись скопирована. Вернитесь в исходный кабинет.';}
  catch{output.focus();output.select();status.textContent='Скопируйте выделенную подпись вручную. Если запрос истёк, создайте новый.';}
 });
}catch(error){status.textContent=readableError(error);}
