const API='/api/account/wallet/personal-proof/';
const get=id=>document.getElementById(id);
async function post(path,body){const r=await fetch(API+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});const data=await r.json();if(!r.ok)throw Error(data.error||'proof_failed');return data;}
function tonBridge(){for(const name of ['tonkeeper','tonkeeperPro']){const b=window[name]?.tonconnect;if(b&&typeof b.connect==='function')return b;}return null;}
for(const asset of ['ETH','TON']){
 const input=get('personal-proof-address-'+asset),button=get('personal-proof-start-'+asset),status=get('personal-proof-status-'+asset);
 if(!input||!button||!status)continue;
 const assets=asset==='ETH'?['ETH']:['TON','USDT'];
 const report=text=>{status.textContent=text;};
 function clear(){for(const a of assets){get('personal-amount-'+a).textContent='—';get('personal-state-'+a).textContent='Не подтверждено';}}
 input.addEventListener('input',()=>{clear();report('Подтвердите новый адрес.');});
 button.addEventListener('click',async()=>{
  button.disabled=true;input.disabled=true;clear();
  try{
   const address=input.value.trim(),isEth=asset==='ETH';
   if(!(isEth?/^0x[0-9a-fA-F]{40}$/:/^[A-Za-z0-9_-]{48}$/).test(address))throw Error('invalid_address');
   const rail=isEth?'ethereum-mainnet':'ton-mainnet';let provider,selected,bridge;
   if(isEth){
    provider=window.ethereum;if(!provider||typeof provider.request!=='function')throw Error('eth_browser_required');
    const accounts=await provider.request({method:'eth_requestAccounts'});
    if(!Array.isArray(accounts)||accounts.length!==1||accounts[0].toLowerCase()!==address.toLowerCase()||await provider.request({method:'eth_chainId'})!=='0x1')throw Error('wallet_mismatch');
    selected=accounts[0];
   }else{bridge=tonBridge();if(!bridge)throw Error('ton_browser_required');}
   report('Получаем одноразовый запрос. Подтверждайте только подпись, не перевод.');
   const challenge=await post('challenge',{asset,rail,address,source:isEth?'trust_wallet':'keeper'});
   let proof;
   if(isEth){
    if(typeof challenge.message!=='string'||!challenge.message.startsWith('CryptoS Wallet2027 personal wallet ownership proof ONLY\n'))throw Error('proof_failed');
    proof={address:selected,signature:await provider.request({method:'personal_sign',params:[challenge.message,selected]})};
   }else{
    if(typeof challenge.payload!=='string'||!/^435032303237544f[0-9a-f]{48}$/.test(challenge.payload))throw Error('proof_failed');
    const event=await bridge.connect(2,{manifestUrl:location.origin+'/account/wallet/personal/personal-tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:challenge.payload}]});
    const items=event?.payload?.items;if(event?.event!=='connect'||!Array.isArray(items))throw Error('proof_failed');
    const a=items.find(i=>i.name==='ton_addr'),p=items.find(i=>i.name==='ton_proof');
    if(a?.network!=='-239'||p?.proof?.payload!==challenge.payload)throw Error('proof_failed');
    proof={address:a.address,network:a.network,proof:p.proof};
   }
   const result=await post('verify',{asset,proof});
   if(result.ownershipVerified!==true||result.financialActivation!==false||result.persisted!==false||result.asset!==asset||result.address!==address)throw Error('proof_failed');
   for(const a of assets){
    const b=Array.isArray(result.publicBalances)?result.publicBalances.find(item=>item.asset===a):null;
    if(b?.status==='public_indexed'&&b.contributesToBalance===false&&typeof b.amount==='string'&&/^[0-9]+(?:\.[0-9]+)?$/.test(b.amount)){
     get('personal-amount-'+a).textContent=b.amount;get('personal-state-'+a).textContent='Публичный баланс · '+(isEth?'Blockscout':'TON Center');
    }else get('personal-state-'+a).textContent='Баланс недоступен';
   }
   report('Владение подтверждено для текущей проверки. Не сохранено в реестре, переводы отключены.');
  }catch(e){const map={invalid_address:'Введите новый публичный адрес.',wallet_mismatch:'Выберите указанный адрес в Ethereum Mainnet.',eth_browser_required:'Откройте страницу во встроенном браузере Trust Wallet.',ton_browser_required:'Откройте страницу во встроенном браузере Tonkeeper.',candidate_rejected:'Адрес не прошёл проверку или уже относится к Crypto Project 2026.',registry_unavailable:'Реестр первого кошелька недоступен.',proof_failed:'Цифровая подпись не подтверждена.',sign_in_required:'Требуется вход владельца.',access_denied:'Доступ запрещён.'};report(map[e.message]||'Проверка не завершена. Проверьте сеть и выбранный адрес.');}
  finally{input.disabled=false;button.disabled=false;}
 });
}
