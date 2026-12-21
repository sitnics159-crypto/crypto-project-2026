const button=document.getElementById('desktop-ton-connect'),open=document.getElementById('desktop-ton-open'),cancel=document.getElementById('desktop-ton-cancel'),status=document.getElementById('desktop-ton-status');
const manifestUrl=location.origin+'/account/wallet/personal/personal-tonconnect-manifest.json';
const API='/api/account/wallet/personal-proof/';
const setStatus=text=>status.textContent=text;
let ui=null,attempt=null;
async function post(path,body,signal){
 const r=await fetch(API+path,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal});
 if(!r.ok)throw Error('proof_rejected');
 return r.json();
}
function finish(message){
 const a=attempt;attempt=null;if(a){clearTimeout(a.timer);a.controller.abort();try{a.unsubscribe?.();}catch{}}
 try{if(ui?.connected)void ui.disconnect().catch(()=>{});}catch{}
 open.hidden=true;open.removeAttribute('href');cancel.hidden=true;button.disabled=false;setStatus(message);
}
async function complete(a,address,network,proof){
 if(attempt!==a||a.verifying)return;
 if(network!=='-239'||proof?.payload!==a.payload){finish('Запрос не соответствует TON Mainnet или текущей подписи.');return;}
 a.verifying=true;setStatus('Проверяем подпись TON Proof…');
 try{
  const result=await post('verify',{address,network,proof},a.controller.signal);
  if(attempt!==a)return;
  if(result.ownershipVerified!==true||result.scope!=='personal_watch_address_ownership_only'||result.financialActivation!==false)throw Error('invalid_proof');
  finish('Владение наблюдаемым адресом подтверждено для текущей сессии. Переводы не активированы.');
 }catch{if(attempt===a)finish('Подпись не подтверждена. Проверьте выбранный адрес Tonkeeper и доступность источников.');}
}
cancel.addEventListener('click',()=>finish('Запрос отменён.'));
button.addEventListener('click',async()=>{
 if(attempt)return;
 button.disabled=true;cancel.hidden=false;setStatus('Готовим запрос TON Proof…');
 const a={controller:new AbortController(),payload:null,verifying:false,timer:null};attempt=a;
 a.timer=setTimeout(()=>{if(attempt===a)finish('Срок запроса истёк. Начните снова.');},300000);
 try{
  const challenge=await post('challenge',{},a.controller.signal);
  if(attempt!==a)return;
  if(typeof challenge.payload!=='string'||! /^[0-9a-f]{64}$/.test(challenge.payload))throw Error('invalid_challenge');
  a.payload=challenge.payload;
  const direct=['tonkeeper','tonkeeperPro'].map(k=>window[k]?.tonconnect).find(b=>typeof b?.connect==='function');
  if(direct){
   setStatus('Подтвердите только TON Proof в расширении Tonkeeper.');
   const event=await direct.connect(2,{manifestUrl,items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:a.payload}]});
   if(attempt!==a)return;
   const items=event?.payload?.items;if(event?.event!=='connect'||!Array.isArray(items))throw Error('connect_rejected');
   const addr=items.find(i=>i.name==='ton_addr'),proof=items.find(i=>i.name==='ton_proof');
   await complete(a,addr?.address,addr?.network,proof?.proof);return;
  }
  for(let i=0;i<50&&!window.TON_CONNECT_UI?.TonConnectUI;i++){if(attempt!==a)return;await new Promise(r=>setTimeout(r,100));}
  if(!window.TON_CONNECT_UI?.TonConnectUI)throw Error('sdk_unavailable');
  ui??=new window.TON_CONNECT_UI.TonConnectUI({manifestUrl,analytics:{enabled:false}});
  ui.setConnectionNetwork('-239');if(ui.connected)await ui.disconnect();
  if(attempt!==a)return;
  a.unsubscribe=ui.connector.onStatusChange(wallet=>{const proof=wallet?.connectItems?.tonProof?.proof;if(proof?.payload===a.payload)void complete(a,wallet?.account?.address,wallet?.account?.chain,proof);});
  ui.setConnectRequestParameters({state:'ready',value:{tonProof:a.payload}});
  const link=ui.connector.connect({universalLink:'https://app.tonkeeper.com/ton-connect',bridgeUrl:'https://bridge.tonapi.io/bridge'},{tonProof:a.payload});
  ui.connector.unPauseConnection();
  const url=new URL(link);if(url.origin!=='https://app.tonkeeper.com'||url.pathname!=='/ton-connect'||!url.searchParams.has('r')||!url.searchParams.has('id'))throw Error('invalid_link');
  open.href=url.href;open.hidden=false;setStatus('Откройте официальный Tonkeeper на компьютере и подтвердите только TON Proof.');
 }catch{if(attempt===a)finish('Подключение Tonkeeper не завершилось. Повторите попытку.');}
});
