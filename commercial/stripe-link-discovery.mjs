import {bindStripeLinkEvidence} from './stripe-link-evidence-worker.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const session=v=>typeof v==='string'&&v.length<=255&&/^cs_test_[A-Za-z0-9]+$/.test(v);
// Internal, disabled-by-default, read-only provider discovery. Never creates
// sessions or grants subscriptions. Every candidate is independently verified.
export async function discoverExpiredStripeLinkEvidence({db,enabled=false,secretKey,invoiceId,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if(!uuid(invoiceId))return {action:'blocked'};
 try{
  const {rows}=await db.query('SELECT * FROM commercial.read_expired_stripe_test_link_order($1)',[invoiceId]);
  if(rows.length!==1||rows[0].invoice_id!==invoiceId)return {action:'blocked'};
  const r=rows[0];
  if(typeof r.payment_link_id!=='string'||!/^plink_[A-Za-z0-9]+$/.test(r.payment_link_id)||r.payment_link_id.length>200)return {action:'blocked'};
  let id=r.session_id;
  if(id==null){
   const q=new URLSearchParams({payment_link:r.payment_link_id,status:'complete',limit:'2'});
   const response=await fetcher('https://api.stripe.com/v1/checkout/sessions?'+q,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive'},signal:AbortSignal.timeout(10000)});
   if(!response.ok)return {action:'unavailable'};
   const list=await response.json();
   if(list?.object!=='list'||list.has_more!==false||!Array.isArray(list.data))return {action:'reconcile'};
   if(list.data.length===0)return {action:'not_found'};
   if(list.data.length!==1)return {action:'reconcile'};
   const s=list.data[0];
   if(s?.object!=='checkout.session'||s.livemode!==false||s.payment_link!==r.payment_link_id||s.status!=='complete'||s.payment_status!=='paid'||s.client_reference_id!==r.reservation_key||s.metadata?.invoice_id!==invoiceId||s.metadata?.reservation_key!==r.reservation_key||s.metadata?.plan_id!=='pro')return {action:'mismatch'};
   id=s.id;
  }
  if(!session(id))return {action:'blocked'};
  return await bindStripeLinkEvidence({db,enabled:true,recoverExpired:true,secretKey,invoiceId,sessionId:id,fetcher});
 }catch{return {action:'reconcile'};}
}
// Cursor must advance even on unavailable/unpaid orders so one bad order
// cannot starve later candidates. Caller persists cursor or starts a new scan.
export async function scanExpiredStripeLinkEvidence({db,enabled=false,secretKey,after=null,limit=10,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if((after!==null&&!uuid(after))||!Number.isInteger(limit)||limit<1||limit>50)return {action:'blocked'};
 try{
  const {rows}=await db.query('SELECT * FROM commercial.list_expired_stripe_test_link_orders($1,$2)',[after,limit]);
  if(rows.length>limit||rows.some(r=>!uuid(r.invoice_id))||rows.some((r,i)=>r.invoice_id<=(i?rows[i-1].invoice_id:after??'')))return {action:'reconcile'};
  const results=[];
  for(const r of rows)results.push({invoiceId:r.invoice_id,...await discoverExpiredStripeLinkEvidence({db,enabled:true,secretKey,invoiceId:r.invoice_id,fetcher})});
  return {action:'scanned',results,nextCursor:rows.length===limit?rows.at(-1).invoice_id:null};
 }catch{return {action:'reconcile'};}
}
