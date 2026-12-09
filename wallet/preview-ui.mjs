import {previewAddress} from './address-preview.mjs';
const byId=id=>document.getElementById(id);
const result=byId('result'), explorer=byId('explorer'), status=byId('status');
function clear(){
 result.hidden=true;
 explorer.removeAttribute('href');
 for(const id of ['network-name','chain','public-address','mode'])byId(id).textContent='';
 status.textContent='';
}
byId('network').addEventListener('change',clear);
byId('address').addEventListener('input',clear);
byId('lookup').addEventListener('submit',event=>{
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
  status.textContent='Формат адреса корректен. Владение и баланс не проверены.';
 }catch{status.textContent='Выберите сеть и введите корректный публичный адрес.';}
});
