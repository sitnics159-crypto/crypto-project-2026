import {previewAddress} from './address-preview.mjs';
import {readPublicBalance} from './balance.mjs';
import {readPublicTokens} from './tokens.mjs';
let generation=0, controller, tokenController, tokenRows=[], shown=0;
function resetTokens(){
 tokenController?.abort(); tokenController=undefined; tokenRows=[]; shown=0;
 byId('tokens').hidden=true; byId('tokens-list').replaceChildren(); byId('tokens-status').textContent=''; byId('more-tokens').hidden=true; byId('load-tokens').disabled=false;
}
function moreTokens(){
 for(const t of tokenRows.slice(shown,shown+50)){
  const li=document.createElement('li');
  li.textContent=(t.symbol||t.name||'ERC-20')+' · '+t.address+' · '+(t.amount??'баланс недоступен');
  byId('tokens-list').append(li);
 }
 shown=Math.min(shown+50,tokenRows.length); byId('more-tokens').hidden=shown>=tokenRows.length;
}

const byId=id=>document.getElementById(id);
const result=byId('result'), explorer=byId('explorer'), status=byId('status');
function clear(){
 generation++; controller?.abort(); resetTokens();
 byId('balance').textContent='';
 result.hidden=true;
 explorer.removeAttribute('href');
 for(const id of ['network-name','chain','public-address','mode'])byId(id).textContent='';
 status.textContent='';
}
byId('network').addEventListener('change',clear);
byId('address').addEventListener('input',clear);
byId('lookup').addEventListener('submit',async event=>{
 event.preventDefault();
 clear();
 try{
  const p=previewAddress(byId('network').value,byId('address').value);
  byId('network-name').textContent=p.network;
  byId('chain').textContent=String(p.chainId);
  byId('public-address').textContent=p.address;
  byId('mode').textContent=p.testnet?'Тестовая сеть.':'Основная сеть. Только просмотр.';
  explorer.href=p.explorer;
  result.hidden=false;
  byId('tokens').hidden=byId('network').value==='shadownet';
  status.textContent='Формат адреса корректен. Владение не проверено.';
  const g=generation, network=byId('network').value;
  controller=new AbortController();
  byId('balance').textContent='Получаем публичный баланс…';
  try {
   const b=await readPublicBalance(network,p.address,{signal:controller.signal});
   if(g===generation)byId('balance').textContent=b.amount+' '+b.currency+(b.testnet?' (тестовые)':'')+' — '+b.source;
  } catch {if(g===generation)byId('balance').textContent='Баланс недоступен. Повторите запрос позже.';}
 }catch{status.textContent='Выберите сеть и введите корректный публичный адрес.';}
});

byId('more-tokens').addEventListener('click',moreTokens);
byId('load-tokens').addEventListener('click',async()=>{
 if(byId('tokens').hidden||byId('load-tokens').disabled)return;
 const g=generation, network=byId('network').value,address=byId('address').value;
 const c=new AbortController(); tokenController=c;
 byId('load-tokens').disabled=true; byId('tokens-list').replaceChildren(); tokenRows=[]; shown=0; byId('more-tokens').hidden=true;
 byId('tokens-status').textContent='Загружаем токены…';
 try{
  const r=await readPublicTokens(network,address,{signal:c.signal});
  if(g!==generation||tokenController!==c)return;
  tokenRows=r.balances; moreTokens();
  byId('tokens-status').textContent=(r.testnet?'Тестовая сеть. ':'')+(r.incomplete?'Данные неполные. ': '')+(tokenRows.length?'Получено записей: '+tokenRows.length:'Blockscout не вернул балансы ERC-20.');
 }catch{if(g===generation&&tokenController===c)byId('tokens-status').textContent='Балансы токенов недоступны. Повторите позже.';}
 finally{if(g===generation&&tokenController===c){tokenController=undefined;byId('load-tokens').disabled=false;}}
});
