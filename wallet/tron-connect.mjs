const button=document.getElementById('connect-tron');
const status=document.getElementById('tron-owner-status');
const address='TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E';
async function post(action,data){
 const response=await fetch('/api/account/tron/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Сервер отклонил запрос.');
 return response.json();
}
if(button&&status){
 if(location.origin!=='https://crypto-project-2026.onrender.com'||!location.pathname.startsWith('/account/'))button.disabled=true;
 button.addEventListener('click',async()=>{
  button.disabled=true;
  try{
   const provider=window.tronLink;
   if(!provider||typeof provider.request!=='function')throw Error('Совместимый настольный TRON-кошелёк не обнаружен.');
   await provider.request({method:'tron_requestAccounts'});
   const wallet=provider.tronWeb||window.tronWeb;
   if(wallet?.defaultAddress?.base58!==address)throw Error('Выберите указанный адрес TRON.');
   if(typeof wallet.trx?.signMessageV2!=='function')throw Error('Кошелёк не поддерживает подпись сообщений TIP-191.');
   const challenge=await post('challenge',{address});
   if(typeof challenge.message!=='string'||challenge.message.length>1024)throw Error('Некорректное сообщение.');
   status.textContent='Подтвердите подпись сообщения в кошельке. Перевод не требуется.';
   const signature=await wallet.trx.signMessageV2(challenge.message);
   const result=await post('verify',{address,signature});
   if(result.verified!==true||result.persisted!==true)throw Error('Подтверждение не сохранено.');
   status.textContent='Владение TRON подтверждено и сохранено. Финансовая регистрация не активирована.';
  }catch(error){status.textContent=error instanceof Error?error.message:'Подпись не подтверждена.';}
  finally{button.disabled=false;}
 });
}
