import { createAuthClient } from '@neon/auth';
import { isEmbeddedMobileAuth, verifiedGoogleSession, androidChromeIntent } from './browser-auth.mjs';
const auth = createAuthClient(location.origin+'/api/auth');
const status = document.querySelector('#status'), signin = document.querySelector('#signin'), signout = document.querySelector('#signout'), wallet = document.querySelector('#wallet');
const external=document.querySelector('#external-login'), externalHint=document.querySelector('#external-hint'), openChrome=document.querySelector('#open-chrome');
const embedded = isEmbeddedMobileAuth(navigator.userAgent);
const externalMessage='Вход Google доступен в обычном Chrome, не во встроенном браузере кошелька.';
function showEntry(){
  signin.hidden=embedded;
  external.hidden=!embedded;externalHint.hidden=!embedded;
  if(embedded)openChrome.href=androidChromeIntent(location.origin,false,navigator.userAgent)||location.origin+'/account';
}
async function refresh(){
  signin.hidden=true;signout.hidden=true;wallet.hidden=true;
  showEntry();
  if(embedded)status.textContent=externalMessage;
  try{
    const result=await auth.getSession();
    if(result.error)throw Error();
    if(!verifiedGoogleSession(result.data)){
      status.textContent=embedded?externalMessage:'Войдите через Google.';
      return;
    }
    signin.hidden=true;external.hidden=true;externalHint.hidden=true;
    signout.hidden=false;
    const preview=await fetch('/api/account/wallet/personal-preview',{cache:'no-store',credentials:'same-origin'});
    if(preview.status===403){status.textContent='Этот аккаунт не является владельцем кошелька.';return;}
    if(!preview.ok)throw Error();
    wallet.hidden=false;
    status.textContent='Вход подтверждён.';
  }catch{
    if(!signout.hidden){status.textContent='Не удалось проверить личный кошелёк. Обновите страницу.';return;}
    showEntry();
    status.textContent=embedded?externalMessage:'Не удалось проверить сессию. Нажмите «Войти через Google» или обновите страницу.';
  }
}
signin.addEventListener('click',async()=>{
  if(embedded){showEntry();status.textContent=externalMessage;return;}
  signin.disabled=true;
  try{const result=await auth.signIn.social({provider:'google',callbackURL:location.origin+'/account',errorCallbackURL:location.origin+'/account?auth=retry'});if(result.error)throw Error();}
  catch{status.textContent='Вход не завершён. Попробуйте снова в Chrome.';signin.disabled=false;}
});
signout.addEventListener('click',async()=>{try{const result=await auth.signOut();if(result.error)throw Error();await refresh();}catch{status.textContent='Не удалось завершить сессию.';}});
void refresh();
