import {discoverExpiredStripeLinkEvidence} from './stripe-link-discovery.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function runStripeRecoveryBatch({db,enabled=false,secretKey,limit=5,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if(!Number.isInteger(limit)||limit<1||limit>10)return {action:'blocked'};
 try{
  const {rows}=await db.query('SELECT * FROM commercial.claim_stripe_test_recovery_jobs($1)',[limit]);
  if(rows.length>limit||rows.some(r=>!uuid(r.invoice_id)||!uuid(r.lease_token)))return {action:'reconcile'};
  const results=[];
  // Concurrent jobs are bounded by the database claim limit. Provider requests remain read-only.
  for(const r of rows){
   const result=await discoverExpiredStripeLinkEvidence({db,enabled:true,secretKey,invoiceId:r.invoice_id,fetcher});
   const action=['recorded','duplicate','not_found','unavailable','reconcile','blocked','mismatch'].includes(result.action)?result.action:'reconcile';
   try{
    const done=await db.query('SELECT commercial.finish_stripe_test_recovery_job($1,$2,$3) AS accepted',[r.invoice_id,r.lease_token,action]);
    results.push({invoiceId:r.invoice_id,action,acknowledged:done.rows[0]?.accepted===true});
   }catch{results.push({invoiceId:r.invoice_id,action,acknowledged:false});}
  }
  return {action:'processed',results};
 }catch{return {action:'reconcile'};}
}
// Explicit opt-in scheduler. Single process overlap is prevented by scheduling
// the next tick only after completion; DB leases protect across processes.
export function startStripeRecoveryScheduler({enabled=false,secretKey,intervalMs=900000,db,fetcher=fetch,onResult=()=>{}}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {stop(){}};
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000)throw Error('Invalid recovery interval');
 let stopped=false,timer;
 const tick=async()=>{
  if(stopped)return;
  try{const result=await runStripeRecoveryBatch({db,enabled:true,secretKey,fetcher});await onResult(result);}catch{}
  finally{if(!stopped){timer=setTimeout(tick,intervalMs);timer.unref?.();}}
 };
 timer=setTimeout(tick,0);timer.unref?.();
 return {stop(){stopped=true;clearTimeout(timer);}};
}
