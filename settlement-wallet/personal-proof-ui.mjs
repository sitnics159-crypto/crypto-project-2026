const API='/api/account/wallet/personal-proof/';
const get=id=>document.getElementById(id);
const providerOk=p=>p&&typeof p.request==='function';
// Trust Wallet's documented namespace takes precedence over window.ethereum.
export function selectPersonalEthProvider(target){
 if(providerOk(target?.trustwallet?.ethereum))return target.trustwallet.ethereum;
 const p=target?.ethereum;if(!providerOk(p))throw Error('eth_browser_required');
 if(Array.isArray(p.providers)&&p.providers.length>1)throw Error('multiple_providers');
 if(Array.isArray(p.providers)&&p.providers.length===1&&providerOk(p.providers[0]))return p.providers[0];
 return p;
}
export async function requestEthAccount(provider,address){
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!Array.isArray(accounts)||accounts.length!==1||typeof accounts[0]!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(accounts[0]))throw Error('select_single_account');
 if(accounts[0].toLowerCase()!==address.toLowerCase())throw Error('wallet_mismatch');
 const chain=await provider.request({method:'eth_chainId'});
 if(chain!=='0x1')throw Error('wrong_chain');
 return accounts[0];
}
export async function postPersonalProof(path,body,{fetcher=fetch,timeoutMs=45000}={}){
 // AbortSignal.timeout is missing from some mobile WebViews. Use AbortController.
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  let r;
  try{r=await fetcher(API+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify(body),signal:controller.signal});}
  catch{throw Error(controller.signal.aborted?'api_timeout':'api_unreachable');}
  if(r.status===401)throw Error('sign_in_required');
  let data;try{data=await r.json();}catch{throw Error('api_invalid_response');}
  if(!r.ok||!data||typeof data!=='object')throw Error(typeof data?.error==='string'?data.error:r.status===403?'proof_failed':'api_invalid_response');
  return data;
 }finally{clearTimeout(timer);}
}
export function proofFailureMessage(error,phase){
 const codes={4001:'Подпись или подключение отменены в кошельке.',4100:'Кошелёк не разрешил доступ. Повторно разрешите подключение нужного адреса.',4200:'В этом браузере кошелёк не поддерживает требуемый метод подписи.',4900:'Кошелёк отключён от сети.',4901:'Кошелёк не подключён к Ethereum Mainnet.','-32002':'В кошельке уже открыт запрос. Завершите его вручную.','-32602':'Кошелёк не принял параметры подписи.'};
 const map={invalid_address:'Введите новый публичный адрес.',wallet_mismatch:'Выбран другой ETH-адрес. Переключитесь на новый кошелёк, а не Crypto Project 2026.',select_single_account:'Выберите ровно один ETH-аккаунт в Trust Wallet.',wrong_chain:'Выберите Ethereum Mainnet (Chain ID 1).',multiple_providers:'Найдено несколько провайдеров. Откройте страницу непосредственно в Trust Wallet.',eth_browser_required:'Откройте страницу во встроенном браузере Trust Wallet.',ton_browser_required:'Откройте страницу во встроенном браузере Tonkeeper.',candidate_rejected:'Адрес не прошёл проверку или уже относится к Crypto Project 2026.',registry_unavailable:'Реестр первого кошелька недоступен.',proof_failed:'Цифровая подпись не подтверждена. Начните новую проверку.',sign_in_required:'Сессия владельца истекла. Войдите через Google в обычном браузере.',access_denied:'Доступ запрещён.',api_timeout:'Сервер не ответил вовремя. Повторите проверку.',api_unreachable:'Нет соединения с защищённым API. Проверьте интернет и активную сессию Google.',api_invalid_response:'Сервер вернул неожиданный ответ. Не подтверждайте перевод.'};
 const code=error?.code;const standard=typeof code==='number'||typeof code==='string'?String(code):'';
 const phaseLabel={account:'подключение ETH-аккаунта',challenge:'создание запроса',sign:'подпись в кошельке',verify:'проверка подписи сервером'}[phase]||'подготовка';
 return (Object.prototype.hasOwnProperty.call(map,error?.message)?map[error.message]:Object.prototype.hasOwnProperty.call(codes,standard)?codes[standard]:'Проверка не завершена.')+' Этап: '+phaseLabel+'.';
}
function tonBridge(){for(const name of ['tonkeeper','tonkeeperPro']){const b=window[name]?.tonconnect;if(b&&typeof b.connect==='function')return b;}return null;}
if(typeof document!=='undefined')for(const asset of ['ETH','TON']){
 const input=get('personal-proof-address-'+asset),button=get('personal-proof-start-'+asset),status=get('personal-proof-status-'+asset);
 if(!input||!button||!status)continue;
 const assets=asset==='ETH'?['ETH']:['TON','USDT'];
 const report=text=>{status.textContent=text;};
 function clear(){for(const a of assets){get('personal-amount-'+a).textContent='—';get('personal-state-'+a).textContent='Не подтверждено';}}
 input.addEventListener('input',()=>{clear();report('Подтвердите новый адрес.');});
 button.addEventListener('click',async()=>{
  button.disabled=true;input.disabled=true;clear();
  let phase='prepare';
  try{
   const address=input.value.trim(),isEth=asset==='ETH';
   if(!(isEth?/^0x[0-9a-fA-F]{40}$/:/^[A-Za-z0-9_-]{48}$/).test(address))throw Error('invalid_address');
   const rail=isEth?'ethereum-mainnet':'ton-mainnet';let provider,selected,bridge;
   if(isEth){
    phase='account';provider=selectPersonalEthProvider(window);
    selected=await requestEthAccount(provider,address);
   }else{bridge=tonBridge();if(!bridge)throw Error('ton_browser_required');}
   report('Получаем одноразовый запрос. Подтверждайте только подпись, не перевод.');
   phase='challenge';const challenge=await postPersonalProof('challenge',{asset,rail,address,source:isEth?'trust_wallet':'keeper'});
   let proof;phase='sign';
   if(isEth){
    if(typeof challenge.message!=='string'||!challenge.message.startsWith('CryptoS Wallet2027 personal wallet ownership proof ONLY\n'))throw Error('proof_failed');
    const signature=await provider.request({method:'personal_sign',params:[challenge.message,selected]});
    if(typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))throw Error('proof_failed');
    proof={address:selected,signature};
   }else{
    if(typeof challenge.payload!=='string'||!/^435032303237544f[0-9a-f]{48}$/.test(challenge.payload))throw Error('proof_failed');
    const event=await bridge.connect(2,{manifestUrl:location.origin+'/account/wallet/personal/personal-tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:challenge.payload}]});
    const items=event?.payload?.items;if(event?.event!=='connect'||!Array.isArray(items))throw Error('proof_failed');
    const a=items.find(i=>i.name==='ton_addr'),p=items.find(i=>i.name==='ton_proof');
    if(a?.network!=='-239'||p?.proof?.payload!==challenge.payload)throw Error('proof_failed');
    proof={address:a.address,network:a.network,proof:p.proof};
   }
   phase='verify';const result=await postPersonalProof('verify',{asset,proof});
   if(result.ownershipVerified!==true||result.financialActivation!==false||result.persisted!==false||result.asset!==asset||result.address!==address)throw Error('proof_failed');
   for(const a of assets){
    const b=Array.isArray(result.publicBalances)?result.publicBalances.find(item=>item.asset===a):null;
    if(b?.status==='public_indexed'&&b.contributesToBalance===false&&typeof b.amount==='string'&&/^[0-9]+(?:\.[0-9]+)?$/.test(b.amount)){
     get('personal-amount-'+a).textContent=b.amount;get('personal-state-'+a).textContent='Публичный баланс · '+(isEth?'Blockscout':'TON Center');
    }else get('personal-state-'+a).textContent='Баланс недоступен';
   }
   report('Владение подтверждено для текущей проверки. Не сохранено в реестре, переводы отключены.');
  }catch(e){report(proofFailureMessage(e,phase));}
  finally{input.disabled=false;button.disabled=false;}
 });
}
