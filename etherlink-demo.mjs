import {createEtherlinkReader, ETHERLINK_SHADOWNET} from './server/etherlink-shadownet.mjs';
export const EXAMPLE='0x4044d5899b57d84e24bf36a3d4fce86b3422378484aad6775c5edb35bf2c8736';
const statuses={not_found:'Не найдено',pending:'Ожидает включения',receipt_unavailable:'Квитанция недоступна',included_success:'Включена, исполнение успешно',included_failed:'Включена, исполнение завершилось ошибкой'};
const amount=v=>v===null||v===undefined?'Недоступно':v+' XTZ (тестовые)';
export function describe(r){
 if(r.testnet!==true||r.network!==ETHERLINK_SHADOWNET.network)throw Error('Unexpected network');
 if(r.address)return [['Сеть',r.network],['Адрес',r.address],['Баланс (latest)',amount(r.balance)],['Источник',r.source]];
 if(!Object.hasOwn(statuses,r.status))throw Error('Unknown status');
 const fields=[['Сеть',r.network],['Хеш',r.hash],['Статус',statuses[r.status]]];
 if(r.status!=='not_found')fields.push(['Отправитель',r.from],['Получатель',r.to??'Создание контракта'],['Заявленная сумма (не подтверждённое поступление)',amount(r.declaredValue)],['Комиссия (gasUsed × effectiveGasPrice)',amount(r.fee)],['Блок',r.block??'Недоступно'],['Время UTC',r.timestamp??'Недоступно'],['Окончательность L1','Не проверена'],['Источник',r.source]);
 return fields;
}
if(typeof document!=='undefined'){
 const reader=createEtherlinkReader(),form=document.querySelector('#lookup'),input=document.querySelector('#query'),submit=document.querySelector('#submit'),sample=document.querySelector('#sample'),status=document.querySelector('#status'),result=document.querySelector('#result'),fields=document.querySelector('#fields'),explorer=document.querySelector('#explorer');
 sample.addEventListener('click',()=>{input.value=EXAMPLE;input.focus()});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const value=input.value.trim(),tx=/^0x[0-9a-fA-F]{64}$/.test(value),addr=/^0x[0-9a-fA-F]{40}$/.test(value);
  result.hidden=true;fields.replaceChildren();explorer.hidden=true;explorer.removeAttribute('href');
  if(!tx&&!addr){status.textContent='Введите корректный публичный адрес или хеш транзакции.';return}
  submit.disabled=true;sample.disabled=true;input.disabled=true;status.textContent='Проверяем Shadownet…';
  try{
   const r=await (tx?reader.readTransaction(value):reader.readBalance(value));
   for(const [label,val] of describe(r)){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=val;fields.append(dt,dd)}
   if(r.status!=='not_found'){explorer.href=ETHERLINK_SHADOWNET.explorer+(tx?'/tx/':'/address/')+value.toLowerCase();explorer.hidden=false}
   result.hidden=false;status.textContent='Проверка завершена. Только тестовые данные.';
  }catch{status.textContent='Не удалось получить проверенные данные. Попробуйте позже или откройте обозреватель.'}
  finally{submit.disabled=false;sample.disabled=false;input.disabled=false}
 });
}
