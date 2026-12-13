import {preparePaynetOrder,matchPaynetFixture} from './paynet-offline-contract.mjs';
// Trusted internal callers only. No HTTP routes, network requests or real entitlements.
const fixtureId=v=>typeof v==='string'&&/^fixture_[A-Za-z0-9_-]{1,120}$/.test(v);
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
const cents=v=>Number.isSafeInteger(v)&&v>0&&v<=2147483647;
export function createPersistentPaynetFixture({db,mode='disabled'}={}){
 const enabled=mode==='offline_fixture';
 const call=async(sql,args,allowed)=>{
  try{
   const r=await db.query(sql,args);
   return r.rows?.length===1&&allowed.includes(r.rows[0]?.action)?{action:r.rows[0].action}:{action:'reconcile'};
  }catch{return {action:'reconcile'};}
 };
 return Object.freeze({
  async reserve(input,{now=Date.now()}={}){
   if(!enabled)return {action:'disabled'};
   if(!stamp(input?.expiresAt)||!cents(input?.amountCents))return {action:'denied'};
   // Validate shape without rejecting an expired identical retry; SQL decides whether
   // an existing reservation matches or whether a new reservation may be created.
   if(!Number.isSafeInteger(now)||now<=0)return {action:'denied'};
   const prepared=preparePaynetOrder(input,{mode,now:Math.min(now,input.expiresAt-1)});
   if(prepared.action!=='fixture_prepared')return prepared;
   const o=prepared.order;
   return call('SELECT commercial.reserve_paynet_fixture($1,$2,$3,$4,$5,$6::timestamptz) AS action',[o.invoiceId,o.userId,o.reservationKey,o.amountCents,o.currency,new Date(o.expiresAt).toISOString()],['fixture_reserved','fixture_duplicate','denied','reconcile']);
  },
  async record(order,evidence){
   if(!enabled)return {action:'disabled'};
   if(!fixtureId(evidence?.paymentId)||!fixtureId(evidence?.eventId)||!stamp(evidence?.paidAt)||!cents(order?.amountCents)||!stamp(order?.expiresAt))return {action:'denied'};
   const matched=matchPaynetFixture(order,evidence,{mode});
   if(matched.action!=='fixture_matched')return matched;
   return call('SELECT commercial.record_paynet_fixture($1,$2,$3,$4,$5,$6,$7::timestamptz) AS action',[order.invoiceId,order.reservationKey,evidence.paymentId,evidence.eventId,order.amountCents,order.currency,new Date(evidence.paidAt).toISOString()],['fixture_recorded','fixture_duplicate','unmatched','denied','reconcile']);
  }
 });
}
