import { createAuthClient } from '@neon/auth';
import { isEmbeddedMobileAuth, verifiedGoogleSession } from './browser-auth.mjs';
const auth = createAuthClient(location.origin+'/api/auth');
const status = document.querySelector('#status'), signin = document.querySelector('#signin'), signout = document.querySelector('#signout'), wallet = document.querySelector('#wallet');
const embedded = isEmbeddedMobileAuth(navigator.userAgent);
async function refresh(){
  signin.hidden=true;signout.hidden=true;wallet.hidden=true;
  try{
    const result=await auth.getSession();
    if(result.error)throw Error();
    if(!verifiedGoogleSession(result.data)){
      signin.hidden=embedded;
      status.textContent=embedded?'Откройте этот адрес в обычном браузере Chrome для входа через Google.':'Войдите через Google.';
      return;
    }
    signout.hidden=false;
    const preview=await fetch('/api/account/wallet/personal-preview',{cache:'no-store',credentials:'same-origin'});
    if(preview.status===403){status.textContent='Этот аккаунт не является владельцем кошелька.';return;}
    if(!preview.ok)throw Error();
    wallet.hidden=false;
    status.textContent='Вход подтверждён.';
    if(!new URLSearchParams(location.search).has('auth'))location.replace(wallet.href);
  }catch{status.textContent='Сервис временно недоступен. Обновите страницу.';}
}
signin.addEventListener('click',async()=>{
  signin.disabled=true;
  try{const result=await auth.signIn.social({provider:'google',callbackURL:location.origin+'/account',errorCallbackURL:location.origin+'/account?auth=retry'});if(result.error)throw Error();}
  catch{status.textContent='Вход не завершён. Попробуйте снова в Chrome.';signin.disabled=false;}
});
signout.addEventListener('click',async()=>{try{const result=await auth.signOut();if(result.error)throw Error();await refresh();}catch{status.textContent='Не удалось завершить сессию.';}});
void refresh();
