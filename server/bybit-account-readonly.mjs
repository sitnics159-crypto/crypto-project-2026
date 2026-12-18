import { createHmac } from 'node:crypto';
import { readBoundedJson } from './bounded-json.mjs';
import { parseBybitBtcAddress } from './bybit-btc-preview.mjs';
import { candidateFromBybitRow } from '../commercial/bybit-btc-reconciliation.mjs';

const base = 'https://api.bybit.com';
const paths = new Set(['/v5/user/query-api','/v5/asset/deposit/query-address',
  '/v5/asset/transfer/query-account-coins-balance','/v5/asset/deposit/query-record']);
const unavailable = () => new Error('Bybit read-only data unavailable');
const decimal = /^-?\d{1,8}(?:\.\d{1,18})?$/;

export async function readBybitAccount({enabled,apiKey,apiSecret,address,fetcher=globalThis.fetch,now=Date.now}={}) {
  if (enabled!==true || !parseBybitBtcAddress(address) ||
      typeof apiKey!=='string' || !apiKey || typeof apiSecret!=='string' || !apiSecret) throw unavailable();
  const signal=AbortSignal.timeout(8000);
  const get=async(path,params={})=>{
    if(!paths.has(path))throw unavailable();
    const url=new URL(base+path);
    for(const [key,value] of Object.entries(params))url.searchParams.set(key,value);
    const timestamp=String(now()),window='5000';
    const sig=createHmac('sha256',apiSecret).update(timestamp+apiKey+window+url.searchParams.toString()).digest('hex');
    try {
      const response=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal,headers:{
        'X-BAPI-API-KEY':apiKey,'X-BAPI-TIMESTAMP':timestamp,'X-BAPI-RECV-WINDOW':window,'X-BAPI-SIGN':sig
      }});
      if(!response.ok)throw unavailable();
      const envelope=await readBoundedJson(response,262144);
      if(envelope?.retCode!==0 || !envelope.result || typeof envelope.result!=='object')throw unavailable();
      return envelope.result;
    } catch {throw unavailable();}
  };
  // Never use an account key whose read-only status or master-account identity is ambiguous.
  const key=await get('/v5/user/query-api');
  if(key.readOnly!==1 || key.apiKey!==apiKey || key.isMaster!==true)throw unavailable();
  const depositAddress=await get('/v5/asset/deposit/query-address',{coin:'BTC',chainType:'BTC'});
  const matching=Array.isArray(depositAddress.chains) && depositAddress.chains.filter(row=>row?.chain==='BTC');
  if(depositAddress.coin!=='BTC'||!matching||matching.length!==1||matching[0].addressDeposit!==address)throw unavailable();

  const balance=async accountType=>{
    const r=await get('/v5/asset/transfer/query-account-coins-balance',{accountType,coin:'BTC',withBonus:'0'});
    if(r.accountType!==accountType||!Array.isArray(r.balance))throw unavailable();
    const rows=r.balance.filter(row=>row?.coin==='BTC');
    if(rows.length!==1||typeof rows[0].walletBalance!=='string'||!decimal.test(rows[0].walletBalance))throw unavailable();
    return rows[0].walletBalance; // exchange-reported amount, not available-to-withdraw or equity
  };
  const deposits=async()=>{
    const r=await get('/v5/asset/deposit/query-record',{coin:'BTC',limit:'50'});
    if(!Array.isArray(r.rows)||r.rows.length>50||typeof r.nextPageCursor!=='string')throw unavailable();
    const rows=r.rows.filter(row=>row?.coin==='BTC'&&row.chain==='BTC'&&row.toAddress===address);
    const candidates=rows.map(row=>candidateFromBybitRow(row,{address,txid:row.txID,now:now()})).filter(Boolean);
    const ids=new Set(),outputs=new Set();
    for(const c of candidates){
      const output=c.txid+':'+c.txIndex;
      if(ids.has(c.depositId)||outputs.has(output))throw unavailable();
      ids.add(c.depositId);outputs.add(output);
    }
    return {candidates,other:rows.length-candidates.length,more:Boolean(r.nextPageCursor)};
  };
  // Independently indicate unavailable fields; an API failure never means zero.
  const results=await Promise.allSettled([balance('FUND'),balance('UNIFIED'),deposits()]);
  const value=i=>results[i].status==='fulfilled'?results[i].value:null;
  return {fund:value(0),unified:value(1),deposits:value(2)};
}

function amount(atomic) {
  const n=BigInt(atomic);
  return String(n/100000000n)+'.'+String(n%100000000n).padStart(8,'0');
}
export async function renderBybitAccountReadonly(html,options={},config={}) {
  const {googleEnabled,financeOwnerEmail,user,address}=options;
  if(!googleEnabled||!financeOwnerEmail||user?.emailVerified!==true||user.banned===true||
     typeof user.email!=='string'||user.email.toLowerCase()!==financeOwnerEmail)return html;
  let details='<p role="status">API Bybit не подключён.</p>';
  if(config.enabled===true){
    try {
      const data=await readBybitAccount({...config,address});
      const line=(name,v)=>'<p>'+name+': '+(v===null?'недоступен':v+' BTC')+'</p>';
      details='<p>Режим ключа и депозитный адрес подтверждены ответом Bybit.</p>'+
        line('FUND — баланс BTC',data.fund)+line('UNIFIED — баланс BTC',data.unified)+
        '<p>Это отдельные биржевые балансы, не баланс публичного адреса, не сумма для вывода и не выручка проекта.</p>'+
        '<h3>Зачисления BTC по данным Bybit</h3>';
      if(data.deposits===null) details+='<p role="status">История зачислений недоступна.</p>';
      else {
        const {candidates,other,more}=data.deposits;
        details+=candidates.length?'<ul>'+candidates.map(c=>'<li>'+amount(c.amountAtomic)+' BTC · '+c.receivedAt+' · '+c.txid+'</li>').join('')+'</ul>':'<p>Подходящих подтверждённых записей на полученной странице нет.</p>';
        details+='<p>Записей на проверяемый адрес, не прошедших условия сверки: '+other+'. '+(more?'Есть следующие страницы. ':'')+'Только первая страница (до 50 записей, последние 30 дней). Требуется ручная сверка с заказами.</p>';
      }
    } catch {details='<p role="status">API Bybit недоступен или не прошёл проверку безопасности. Баланс неизвестен.</p>';}
  }
  return String(html).replace('</main>','<section id="bybit-account-readonly"><h2>Bybit — биржевой аккаунт BTC (только чтение)</h2>'+details+'<p>Финансовый реестр не изменяется. Приём платежей и переводы не активированы.</p></section></main>');
}
