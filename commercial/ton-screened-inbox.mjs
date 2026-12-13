import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {recordReceipt} from './dual-channel-persistence.mjs';
import {screenUsdtTransfer} from './ton-usdt-composed-screen.mjs';
// Only server-owned owner configuration. No balance or subscription mutation.
export async function stageScreenedUsdt(pool,input,expectedOwner,{fetcher=fetch}={}){
 const snapshot=Object.freeze({channel:input.channel,currency:input.currency,network:input.network,reference:input.reference,amount:input.amount});
 const r=normalizeReceipt(snapshot);
 if(r.channel!=='ton')throw Error('Invalid channel');
 if(await screenUsdtTransfer(snapshot,expectedOwner,{fetcher})!=='candidate')return {status:'unverified'};
 const db=await pool.connect();
 try{
 await db.query('BEGIN');
 await recordReceipt(db,snapshot);
 await db.query('COMMIT');
 return {status:'staged_unverified',receiptKey:r.key};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
 finally{db.release();}
}
