const API='/api/account/wallet/personal-proof/';
const get=id=>document.getElementById(id);
const status=get('personal-proof-status'),button=get('personal-proof-start');
const report=text=>{status.textContent=text;};
async function post(path,body){const r=await fetch(API+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});const data=await r.json();if(!r.ok)throw Error(data.error||'proof_failed');return data;}
function tonBridge(){for(const name of ['tonkeeper','tonkeeperPro']){const b=window[name]?.tonconnect;if(b&&typeof b.connect==='function')return b;}return null;}
button?.addEventListener('click',async()=>{
 button.disabled=true;
 try{
  const asset=get('personal-proof-asset').value,address=get('personal-proof-address').value.trim();
  if(!['ETH','USDT'].includes(asset)||!address)throw Error('Укажите новый публичный адрес.');
  const rail=asset==='ETH'?'ethereum-mainnet':'ton-mainnet';
  let provider,bridge,selected;
  if(asset==='ETH'){
   provider=window.ethereum;
   if(!provider||typeof provider.request!=='function')throw Error('Откройте страницу во встроенном браузере Ethereum-кошелька.');
   const accounts=await provider.request({method:'eth_requestAccounts'});
   if(!Array.isArray(accounts)||accounts.length!==1||accounts[0].toLowerCase()!==address.toLowerCase()||await provider.request({method:'eth_chainId'})!=='0x1')throw Error('Выберите указанный новый адрес в сети Ethereum Mainnet.');
   selected=accounts[0];
  }else{
   bridge=tonBridge();if(!bridge)throw Error('Откройте страницу во встроенном браузере Tonkeeper.');
  }
  report('Получаем одноразовый запрос. Подтверждайте только подпись, не перевод.');
  const challenge=await post('challenge',{asset,rail,address,source:asset==='ETH'?'self_custody':'keeper'});
  let proof;
  if(asset==='ETH'){
   if(typeof challenge.message!=='string'||!challenge.message.startsWith('CryptoS Wallet2027 personal wallet ownership proof ONLY\n'))throw Error('Неверный запрос подписи.');
   const signature=await provider.request({method:'personal_sign',params:[challenge.message,selected]});
   proof={address:selected,signature};
  }else{
   if(typeof challenge.payload!=='string'||!/^435032303237544f[0-9a-f]{48}$/.test(challenge.payload))throw Error('Неверный запрос TON Proof.');
   const event=await bridge.connect(2,{manifestUrl:location.origin+'/account/wallet/personal/personal-tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:challenge.payload}]});
   const items=event?.payload?.items;if(event?.event!=='connect'||!Array.isArray(items))throw Error('Tonkeeper не вернул подтверждение.');
   const a=items.find(i=>i.name==='ton_addr'),p=items.find(i=>i.name==='ton_proof');
   if(a?.network!=='-239'||p?.proof?.payload!==challenge.payload)throw Error('Неверная сеть или подпись.');
   proof={address:a.address,network:a.network,proof:p.proof};
  }
  const result=await post('verify',{asset,proof});
  if(result.ownershipVerified!==true||result.financialActivation!==false||result.persisted!==false)throw Error('Сервер не подтвердил подпись.');
  const b=result.publicBalance;
  report('Владение подтверждено для текущей проверки. '+(b?.status==='public_indexed'?'Публичный баланс: '+b.amount+' '+b.asset+' ('+b.source+').':'Публичный баланс недоступен.')+' Не сохранено в реестре, переводы отключены.');
 }catch(e){const map={candidate_rejected:'Адрес не прошёл проверку или уже относится к Crypto Project 2026.',registry_unavailable:'Реестр первого кошелька недоступен.',proof_failed:'Цифровая подпись не подтверждена.',sign_in_required:'Требуется вход владельца.',access_denied:'Доступ запрещён.'};report(map[e.message]||'Проверка не завершена. Убедитесь, что выбран новый адрес, верная сеть и подходящий браузер кошелька.');}
 finally{button.disabled=false;}
});
