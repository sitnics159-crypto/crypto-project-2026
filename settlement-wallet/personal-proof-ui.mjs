const API='/api/account/wallet/personal-proof/';
const get=id=>document.getElementById(id);
const status=get('personal-proof-status'),button=get('personal-proof-start'),addressInput=get('personal-proof-address');
const report=text=>{status.textContent=text;};
async function post(path,body){const r=await fetch(API+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});const data=await r.json();if(!r.ok)throw Error(data.error||'proof_failed');return data;}
function tonBridge(){for(const name of ['tonkeeper','tonkeeperPro']){const b=window[name]?.tonconnect;if(b&&typeof b.connect==='function')return b;}return null;}
function clearBalances(){for(const asset of ['TON','USDT']){get('personal-amount-'+asset).textContent='—';get('personal-state-'+asset).textContent='Не подтверждено';}}
addressInput?.addEventListener('input',()=>{clearBalances();report('Подтвердите новый адрес через Tonkeeper.');});
button?.addEventListener('click',async()=>{
 button.disabled=true;addressInput.disabled=true;clearBalances();
 try{
  const address=addressInput.value.trim();
  if(!/^[A-Za-z0-9_-]{48}$/.test(address))throw Error('invalid_address');
  const bridge=tonBridge();if(!bridge)throw Error('wallet_browser_required');
  report('Получаем одноразовый запрос TON Proof. Подтверждайте только подпись, не перевод.');
  const challenge=await post('challenge',{asset:'TON',rail:'ton-mainnet',address,source:'keeper'});
  if(typeof challenge.payload!=='string'||!/^435032303237544f[0-9a-f]{48}$/.test(challenge.payload))throw Error('proof_failed');
  const event=await bridge.connect(2,{manifestUrl:location.origin+'/account/wallet/personal/personal-tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:challenge.payload}]});
  const items=event?.payload?.items;if(event?.event!=='connect'||!Array.isArray(items))throw Error('proof_failed');
  const a=items.find(i=>i.name==='ton_addr'),p=items.find(i=>i.name==='ton_proof');
  if(a?.network!=='-239'||p?.proof?.payload!==challenge.payload)throw Error('proof_failed');
  const result=await post('verify',{asset:'TON',proof:{address:a.address,network:a.network,proof:p.proof}});
  if(result.ownershipVerified!==true||result.financialActivation!==false||result.persisted!==false||result.asset!=='TON'||result.address!==address)throw Error('proof_failed');
  for(const asset of ['TON','USDT']){
   const b=Array.isArray(result.publicBalances)?result.publicBalances.find(item=>item.asset===asset):null;
   if(b?.status==='public_indexed'&&b.contributesToBalance===false&&typeof b.amount==='string'&&/^[0-9]+(?:\.[0-9]+)?$/.test(b.amount)){
     get('personal-amount-'+asset).textContent=b.amount;get('personal-state-'+asset).textContent='Публичный баланс · TON Center';
   }else get('personal-state-'+asset).textContent='Баланс недоступен';
  }
  report('Владение TON-адресом подтверждено для текущей проверки. Не сохранено в реестре, переводы отключены.');
 }catch(e){const map={invalid_address:'Введите новый публичный TON-адрес.',wallet_browser_required:'Откройте страницу во встроенном браузере Tonkeeper.',candidate_rejected:'Адрес не прошёл проверку или уже относится к Crypto Project 2026.',registry_unavailable:'Реестр первого кошелька недоступен.',proof_failed:'Цифровая подпись не подтверждена.',sign_in_required:'Требуется вход владельца.',access_denied:'Доступ запрещён.'};report(map[e.message]||'Проверка не завершена. Проверьте адрес и Tonkeeper.');}
 finally{addressInput.disabled=false;button.disabled=false;}
});
