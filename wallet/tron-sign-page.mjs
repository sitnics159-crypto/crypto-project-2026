import {TRON_ORIGIN,readMobileChallenge,signOwnership,readableError} from './tron-signing.mjs';
const byId=id=>document.getElementById(id);
const button=byId('tron-sign-button'),status=byId('tron-sign-status'),output=byId('tron-sign-output');
try{
 if(location.origin!==TRON_ORIGIN||location.pathname!=='/account/wallet/tron-sign.html')throw Error('Откройте официальный запрос Crypto Project 2026.');
 const message=readMobileChallenge(location.hash);
 byId('tron-sign-message').value=message;
 status.textContent='Откройте эту страницу в DApp-браузере Keeper и выберите TRON. Проверьте адрес и подтвердите только подпись сообщения, не транзакцию.';
 button.disabled=false;
 button.addEventListener('click',async()=>{
  button.disabled=true;
  try{
   output.value=await signOwnership(window,message,()=>{status.textContent='Подтвердите сообщение в кошельке.';});
   byId('tron-sign-result').hidden=false;
   status.textContent='Подпись сформирована. Владение будет подтверждено только после проверки в исходном кабинете.';
  }catch(error){status.textContent=readableError(error);button.disabled=false;}
 });
 byId('tron-sign-copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(output.value);status.textContent='Подпись скопирована. Вернитесь в исходный кабинет.';}
  catch{output.focus();output.select();status.textContent='Скопируйте выделенную подпись вручную.';}
 });
}catch(error){status.textContent=readableError(error);}
