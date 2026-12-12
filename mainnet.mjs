import {createReportSnapshot} from './insight-report.mjs';
const $=id=>document.getElementById(id), base='https://crypto-project-2026.onrender.com/api/mainnet/', addr=/^0x[\da-f]{40}$/i, hash=/^0x[\da-f]{64}$/i;
let generation=0, state=null, controller;
function eth(v){if(!/^\d+$/.test(String(v)))return '—';const s=String(v).padStart(19,'0');return s.slice(0,-18)+'.'+s.slice(-18)+' ETH'}
async function get(path,signal){const r=await fetch(base+path,{signal,headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function clearReport(){$('report-panel').hidden=true;$('report-text').textContent=''}
function tokenAmount(t){const v=t.total?.value,d=t.total?.decimals??t.token?.decimals;if(typeof v!=='string'||!/^\d+$/.test(v))return '—';if(d==null||!/^\d{1,3}$/.test(String(d))||Number(d)>255)return v+' (raw units)';const n=Number(d),s=v.padStart(n+1,'0');return n?s.slice(0,-n)+'.'+s.slice(-n):s}
function renderTransfers(items){for(const t of items){const li=document.createElement('li');li.textContent=[t.transaction_hash,t.from?.hash,t.to?.hash,tokenAmount(t),t.token?.symbol].filter(Boolean).join(' | ');$('transfers').append(li)}}
function selectedTransfers(s){
 const f=$('transfer-filter').value,q=s.q.toLowerCase();
 return s.items.filter(t=>{const from=t?.from?.hash,to=t?.to?.hash;if(f==='all')return true;if(typeof from!=='string'||typeof to!=='string'||!addr.test(from)||!addr.test(to))return false;return (f==='incoming'?to.toLowerCase()===q&&from.toLowerCase()!==q:from.toLowerCase()===q&&to.toLowerCase()!==q)});
}
function refreshTransfers(s){
 const items=s.isAddress?selectedTransfers(s):s.items;
 $('transfers').replaceChildren();renderTransfers(items);
 $('csv').disabled=!s.isAddress||!items.length;
 $('transfer-count').textContent=(language.value==='ru'?'Показано / загружено: ':'Shown / loaded: ')+items.length+' / '+s.items.length+(s.incomplete?(language.value==='ru'?' · Неполная выборка: Ethereum RPC, 4 токена, последние 20 000 блоков':' · Partial sample: Ethereum RPC, 4 tokens, latest 20,000 blocks'):'');
}
$('transfer-filter').addEventListener('change',()=>{if(state?.isAddress){clearReport();refreshTransfers(state)}});
function csvCell(value){let v=String(value??'');if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'}
$('csv').addEventListener('click',()=>{
 const s=state;if(!s?.isAddress)return;
 const rows=selectedTransfers(s);if(!rows.length)return;
 const header=['transaction_hash','log_index','from','to','amount_raw','decimals','token_symbol'];
 const csv=[header,...rows.map(t=>[t.transaction_hash,t.log_index,t.from?.hash,t.to?.hash,t.total?.value,t.total?.decimals??t.token?.decimals,t.token?.symbol])].map(row=>row.map(csvCell).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='mainnet-'+s.q+'-'+$('transfer-filter').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
function cursor(raw){
 if(raw==null)return null;
 if(typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid pagination cursor');
 const entries=Object.entries(raw);
 if(!entries.length||entries.some(([k,v])=>!['block_number','index','log_index','items_count'].includes(k)||!((typeof v==='string'&&/^\d{1,20}$/.test(v))||(typeof v==='number'&&Number.isSafeInteger(v)&&v>=0))))throw Error('Invalid pagination cursor');
 return new URLSearchParams(entries.sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,BigInt(v).toString()])).toString();
}
async function page(s){
 const p=s.next||'',data=await get(s.path+'/token-transfers'+(p?'?'+p:''),s.signal);
 if(state!==s)return;
 if(!Array.isArray(data.items)||data.items.some(t=>!t||typeof t!=='object'||Array.isArray(t)))throw Error('Incomplete transfers');
 const next=cursor(data.next_page_params);\n s.source=data.source==='ethereum-rpc'?'Ethereum JSON-RPC (PublicNode)':'Blockscout';\n s.incomplete=data.incomplete===true;\n s.coverage=typeof data.coverage==='string'?data.coverage:null;
 if(next&&(next===p||s.seenPages.has(next)))throw Error('Repeated pagination cursor');
 const transferKey=t=>{
  const h=t.transaction_hash,i=t.log_index;
  if(typeof h!=='string'||!hash.test(h)||!((typeof i==='string'&&/^\d{1,20}$/.test(i))||(typeof i==='number'&&Number.isSafeInteger(i)&&i>=0)))return null;
  return h.toLowerCase()+':'+BigInt(i).toString();
 };
 const seen=new Set(s.items.map(transferKey).filter(k=>k!==null));
 const fresh=data.items.filter(t=>{const key=transferKey(t);if(key===null)return true;if(seen.has(key))return false;seen.add(key);return true});
 if(p)s.seenPages.add(p);
 s.items.push(...fresh);s.next=next;s.pageError=false;refreshTransfers(s);$('more').hidden=!s.next;
}
$('lookup').addEventListener('submit',async e=>{e.preventDefault();controller?.abort();controller=new AbortController();const signal=controller.signal,g=++generation,q=$('query').value.trim();state=null;$('transfer-count').textContent='';$('transfer-controls').hidden=true;$('transfer-filter').value='all';$('csv').disabled=true;clearReport();$('details').hidden=true;$('transfers').replaceChildren();$('more').hidden=true;$('more').disabled=false;$('report').disabled=true;if(!addr.test(q)&&!hash.test(q)){$('status').textContent='Invalid address or transaction hash';return}const isAddress=addr.test(q),path=(isAddress?'addresses/':'transactions/')+q; $('status').textContent='Loading…';try{const d=await get(path,signal);if(g!==generation)return;if(d.hash?.toLowerCase()!==q.toLowerCase())throw Error('Unexpected response');$('summary').textContent=isAddress?['Address: '+d.hash,'Balance: '+eth(d.coin_balance),'Block: '+(d.block_number_balance_updated_at??'—')].join('\n'):['Transaction: '+d.hash,'Status: '+(d.status??'—'),'From: '+(d.from?.hash??'—'),'To: '+(d.to?.hash??'—'),'Value: '+eth(d.value),'Fee: '+eth(d.fee?.value),'Block: '+(d.block_number??'—'),'Time: '+(d.timestamp??'—')].join('\n');$('explorer').href='https://eth.blockscout.com/'+(isAddress?'address/':'tx/')+q;$('details').hidden=false;const s={path,items:[],next:null,seenPages:new Set(),pageError:false,signal,q,isAddress};state=s;$('transfer-controls').hidden=!isAddress;await page(s);if(state!==s)return;$('report').disabled=!isAddress;$('status').textContent='OK — Ethereum Mainnet'}catch(err){if(g===generation)$('status').textContent='Request failed: '+err.message}});
$('more').addEventListener('click',async()=>{const s=state;if(!s?.next)return;clearReport();$('more').disabled=true;$('report').disabled=true;try{await page(s);if(state===s){$('report').disabled=!s.isAddress;$('status').textContent='OK — Ethereum Mainnet'}}catch(e){if(state===s){s.pageError=true;$('status').textContent='Request failed: '+e.message;$('report').disabled=!s.isAddress}}finally{if(state===s)$('more').disabled=false}});
$('report').addEventListener('click',()=>{const s=state;if(!s?.isAddress)return;const r=createReportSnapshot({address:s.q,transfers:s.items,filter:$('transfer-filter').value,hasMore:!!s.next,loading:false,error:'',generatedAt:new Date().toISOString(),network:'Ethereum Mainnet'});if(!r)return;$('report-text').textContent=['Ethereum Mainnet — real public blockchain data','Source: '+(s.source||'Blockscout'),'Coverage: '+(s.coverage||'indexed provider records'),'Incomplete: '+(s.incomplete?'yes':'no'),'Address: '+r.address,'UTC: '+r.generatedAt,'Filter: '+r.filter,'Shown: '+selectedTransfers(s).length,...Object.entries(r.summary).map(([k,v])=>k+': '+v),'More pages: '+r.hasMore,...(s.pageError?['Warning: pagination failed; report is incomplete.']:[]),'Loaded records only; not financial advice.'].join('\n');$('report-panel').hidden=false});$('print').onclick=()=>window.print();

const language=$('language');
const translations={
ru:['Сеть','Sepolia — тестовая сеть','Язык','Реальные публичные данные. Только чтение. Не финансовый совет.','Адрес или хеш транзакции','Проверить','Данные','Ещё','Аналитический отчёт','Сохранить PDF'],
en:['Network','Sepolia — test network','Language','Real public data. Read-only. Not financial advice.','Address or transaction hash','Check','Details','More','Analytical report','Save PDF']
};
const dynamicLabels={"Filter":"Фильтр","Shown":"Показано","Address":"Адрес","Balance":"Баланс","Block":"Блок","Transaction":"Транзакция","Status":"Статус","From":"Отправитель","To":"Получатель","Value":"Сумма","Fee":"Комиссия","Time":"Время","Source":"Источник","More pages":"Есть ещё страницы","loaded":"Загружено","incoming":"Входящие","outgoing":"Исходящие","self":"Собственные","unknown":"Неопределённые"};
const phrases={
'Invalid address or transaction hash':'Некорректный адрес или хеш транзакции',
'Loading…':'Загрузка…',
'OK — Ethereum Mainnet':'Успешно — Ethereum Mainnet',
'Ethereum Mainnet — real public blockchain data':'Ethereum Mainnet — реальные публичные данные блокчейна',
'Loaded records only; not financial advice.':'Только загруженные записи; не финансовый совет.',
'Request failed: ':'Ошибка запроса: ',
'Incomplete transfers':'Неполные данные переводов',
'Invalid pagination cursor':'Некорректный курсор пагинации',
'Repeated pagination cursor':'Повторный курсор пагинации',
'Warning: pagination failed; report is incomplete.':'Предупреждение: ошибка пагинации; отчёт неполный.',
'Unexpected response':'Неожиданный ответ сервера'
};
function localPhrase(s){for(const [en,ru] of Object.entries(phrases)){if(s===en||s===ru)return language.value==='ru'?ru:en;if(en==='Request failed: '&&(s.startsWith(en)||s.startsWith(ru)))return (language.value==='ru'?ru:en)+localPhrase(s.slice(s.startsWith(en)?en.length:ru.length))}return s}
function translateDynamic(){
 const status=$('status');status.textContent=localPhrase(status.textContent);
 $('report-panel').querySelector('h2').textContent=language.value==='ru'?'Аналитический отчёт Crypto Insight':'Crypto Insight Report';
 for(const id of ['summary','report-text']){
 const el=$(id);
 el.textContent=el.textContent.split('\n').map(line=>{
 const i=line.indexOf(': ');if(i<0)return localPhrase(line);
 const key=line.slice(0,i),value=line.slice(i+2);
 const canonical=Object.keys(dynamicLabels).find(k=>k===key||dynamicLabels[k]===key);
 let v=value;
 if(canonical==='More pages')v=language.value==='ru'?({true:'Да',false:'Нет'}[value]||value):({'Да':'true','Нет':'false'}[value]||value);
 if(canonical==='Filter')v=language.value==='ru'?({all:'Все',incoming:'Входящие',outgoing:'Исходящие'}[value]||value):({'Все':'all','Входящие':'incoming','Исходящие':'outgoing'}[value]||value);
 if(canonical==='Status')v=language.value==='ru'?({ok:'Успешно',error:'Ошибка'}[value]||value):({'Успешно':'ok','Ошибка':'error'}[value]||value);
 return canonical?(language.value==='ru'?dynamicLabels[canonical]:canonical)+': '+v:localPhrase(line);
 }).join('\n');
 }
}
const observer=new MutationObserver(()=>{observer.disconnect();translateDynamic();watchDynamic()});
function watchDynamic(){for(const id of ['summary','report-text','status'])observer.observe($(id),{childList:true,characterData:true,subtree:true})}
watchDynamic();
function applyLanguage(){
 observer.disconnect();translateDynamic();watchDynamic();
 const t=translations[language.value]||translations.ru;
 document.documentElement.lang=language.value;
 document.querySelector('nav').setAttribute('aria-label',t[0]);
 document.querySelector('nav a').textContent=t[1];
 document.querySelector('label[for="language"]').textContent=t[2];
 document.querySelector('main > p').textContent=t[3];
 document.querySelector('label[for="query"]').textContent=t[4];
 document.querySelector('#lookup button').textContent=t[5];
 document.querySelector('#details h2').textContent=t[6];
 const ru=language.value==='ru';document.querySelector('label[for="transfer-filter"]').textContent=ru?'Фильтр загруженных переводов':'Loaded transfer filter';
 for(const [i,label] of (ru?['Все','Входящие','Исходящие']:['All','Incoming','Outgoing']).entries())$('transfer-filter').options[i].textContent=label;
 if(state)refreshTransfers(state);
 $('more').textContent=t[7];$('report').textContent=t[8];$('print').textContent=t[9];
}
try{const saved=localStorage.getItem('crypto-mainnet-language');if(saved==='ru'||saved==='en')language.value=saved}catch{}
language.addEventListener('change',()=>{try{localStorage.setItem('crypto-mainnet-language',language.value)}catch{}applyLanguage()});
applyLanguage();
