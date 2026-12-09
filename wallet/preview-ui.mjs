import {previewAddress} from './address-preview.mjs';
import {readPublicBalance} from './balance.mjs';
let generation=0, controller;
const byId=id=>document.getElementById(id);
const result=byId('result'), explorer=byId('explorer'), status=byId('status');
function clear(){
 generation++; controller?.abort();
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
