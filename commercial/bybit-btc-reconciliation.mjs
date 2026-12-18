import {createHmac} from 'node:crypto';
import {parseBybitBtcAddress} from '../server/bybit-btc-preview.mjs';

const txPattern=/^[0-9a-f]{64}$/;
const idPattern=/^[0-9]{1,40}$/;
const maxSatoshis=21000000n*100000000n;

// No floating-point currency arithmetic. No credit is inferred from a chain transaction.
function satoshis(value){
 if(typeof value!=='string'||!/^\d{1,8}(?:\.\d{1,8})?$/.test(value))return null;
 const [whole,fraction='']=value.split('.');
 const amount=BigInt(whole)*100000000n+BigInt(fraction.padEnd(8,'0'));
 return amount>0n&&amount<=maxSatoshis?amount.toString():null;
}
export function candidateFromBybitRow(row,{address,txid,now=Date.now()}={}){
 if(!parseBybitBtcAddress(address)||!txPattern.test(txid??'')||
    !row||row.coin!=='BTC'||row.chain!=='BTC'||row.toAddress!==address||row.txID!==txid||
    row.status!==3||row.depositType!=='0'||(row.travelRuleStatus!==undefined&&row.travelRuleStatus!==0)||
    typeof row.id!=='string'||!idPattern.test(row.id)||
    typeof row.txIndex!=='string'||!/^\d{1,10}$/.test(row.txIndex)||Number(row.txIndex)>4294967295||
    typeof row.successAt!=='string'||!/^\d{13}$/.test(row.successAt)||Number(row.successAt)>now||
    typeof row.confirmations!=='string'||!/^\d{1,9}$/.test(row.confirmations)||Number(row.confirmations)<1||
    (row.depositFee!==''&&row.depositFee!=='0'&&row.depositFee!=='0.00000000'))return null;
 const amountAtomic=satoshis(row.amount);
 if(!amountAtomic)return null;
 return Object.freeze({source:'bybit',depositId:row.id,txid,txIndex:Number(row.txIndex),address,amountAtomic,
   currency:'BTC',decimals:8,receivedAt:new Date(Number(row.successAt)).toISOString(),reviewRequired:true});
}

// Query one specified transaction only using a dedicated read-only HMAC credential.
// No trading, withdrawal, transfer or order-creation endpoint is available.
export async function readBybitBtcCandidates({enabled=false,apiKey,apiSecret,address,txid,fetcher=fetch,now=Date.now()}={}){
 if(enabled!==true||typeof apiKey!=='string'||!apiKey||typeof apiSecret!=='string'||!apiSecret||
    !parseBybitBtcAddress(address)||!txPattern.test(txid??'')||!Number.isSafeInteger(now))throw Error('Bybit deposit inquiry not configured');
 const url=new URL('https://api.bybit.com/v5/asset/deposit/query-record');
 url.searchParams.set('coin','BTC');url.searchParams.set('txID',txid);url.searchParams.set('limit','50');
 const timestamp=String(now),window='5000';
 const signature=createHmac('sha256',apiSecret).update(timestamp+apiKey+window+url.searchParams.toString()).digest('hex');
 let envelope;
 try{
  const response=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),headers:{
   'X-BAPI-API-KEY':apiKey,'X-BAPI-TIMESTAMP':timestamp,'X-BAPI-RECV-WINDOW':window,'X-BAPI-SIGN':signature
  }});
  if(!response.ok)throw Error();
  const body=await response.text();if(body.length>262144)throw Error();
  envelope=JSON.parse(body);
 }catch{throw Error('Bybit deposit inquiry unavailable');}
 if(envelope?.retCode!==0||!Array.isArray(envelope.result?.rows)||envelope.result.rows.length>50||envelope.result.nextPageCursor)
   throw Error('Bybit deposit inquiry incomplete');
 return envelope.result.rows.map(row=>candidateFromBybitRow(row,{address,txid,now})).filter(Boolean);
}

// Staging only. No financial receipt, revenue, or subscription is created.
// The candidate must always be freshly rechecked and matched to a documented order before settlement.
export async function stageBybitBtcCandidates({db,enabled=false,apiKey,apiSecret,address,txid,fetcher,now}={}){
 if(enabled!==true||typeof db?.connect!=='function')throw Error('Bybit staging disabled');
 const candidates=await readBybitBtcCandidates({enabled,apiKey,apiSecret,address,txid,fetcher,now});
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  for(const c of candidates){
   const result=await client.query(`INSERT INTO owner_finance.bybit_btc_candidates
      (deposit_id,txid,tx_index,recipient,amount_atomic,received_at)
      VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(deposit_id) DO UPDATE SET last_checked_at=clock_timestamp()
      WHERE bybit_btc_candidates.txid=EXCLUDED.txid AND bybit_btc_candidates.tx_index=EXCLUDED.tx_index
        AND bybit_btc_candidates.recipient=EXCLUDED.recipient AND bybit_btc_candidates.amount_atomic=EXCLUDED.amount_atomic
        AND bybit_btc_candidates.received_at=EXCLUDED.received_at RETURNING deposit_id`,
      [c.depositId,c.txid,c.txIndex,c.address,c.amountAtomic,c.receivedAt]);
   if(result.rowCount!==1)throw Error('Conflicting Bybit deposit evidence; manual review required');
  }
  await client.query('COMMIT');
 }catch(error){
  await client.query('ROLLBACK');
  throw error;
 }finally{client.release();}
 return {candidates:candidates.length,financialActivation:false,reviewRequired:true};
}
