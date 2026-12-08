import {persistPaymentIncident} from './payment-incident-runtime.mjs';
// Read-only sandbox financial report. Never represents real income.
export function paymentReportConfig(env){
 if(env.PAYMENT_REPORT_MODE!=='sandbox')return null;
 const u=new URL(env.PAYMENT_REPORT_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.password||u.username!=='payment_report_service'||u.pathname!=='/neondb'||!['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(u.hostname)||(u.port&&u.port!=='5432')||u.hash)throw Error('Invalid report database');
 if(env.DATABASE_URL){const p=new URL(env.DATABASE_URL);if(p.hostname.replace('-pooler.','.')===u.hostname.replace('-pooler.','.')&&p.pathname===u.pathname)throw Error('Primary database forbidden');}
 u.search='';return u.href;
}
export async function verifyPaymentReportRole(db){
 const {rows}=await db.query(`SELECT current_user='payment_report_service' AS identity,
 pg_has_role(current_user,'payment_report_worker','MEMBER') AS member,
 has_function_privilege(current_user,'commercial.read_test_payment_report()','EXECUTE') AS report_ok,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p','v','m') AND (has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT'))) AS direct_access,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='commercial' AND p.prosecdef AND p.oid!='commercial.read_test_payment_report()'::regprocedure AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS other_definer`);
 const r=rows[0];return rows.length===1&&r.identity===true&&r.member===true&&r.report_ok===true&&r.elevated===false&&r.direct_access===false&&r.other_definer===false;
}
const fields=Object.freeze(['stripe_initial_cents','stripe_renewal_cents','stripe_refund_cents','stripe_net_cents','stripe_ledger_mismatches','stripe_unactivated_receipts','stripe_recovery_pending','stripe_recovery_review','stripe_cancel_pending','stripe_cancel_review','paynet_total','paynet_matched','paynet_pending','paynet_expired','paynet_invalid','paynet_matched_cents','paynet_review_open','paynet_review_matched','paynet_review_unchecked']);
export async function readPaymentReport(db){
 try{
  const {rows}=await db.query('SELECT * FROM commercial.read_test_payment_report()');
  const r=rows[0];
  if(rows.length!==1||!r||fields.some(k=>typeof r[k]!=='string'||!(k==='stripe_net_cents'?/^-?(0|[1-9][0-9]{0,29})$/:/^(0|[1-9][0-9]{0,29})$/).test(r[k])))return {action:'reconcile'};
  const n=k=>BigInt(r[k]);
  if(n('stripe_net_cents')!==n('stripe_initial_cents')+n('stripe_renewal_cents')-n('stripe_refund_cents')||n('paynet_total')!==n('paynet_matched')+n('paynet_pending')+n('paynet_expired')+n('paynet_invalid')||n('paynet_matched_cents')<n('paynet_matched'))return {action:'reconcile'};
  const attention=['stripe_ledger_mismatches','stripe_unactivated_receipts','stripe_recovery_pending','stripe_recovery_review','stripe_cancel_pending','stripe_cancel_review','paynet_pending','paynet_expired','paynet_invalid','paynet_review_open','paynet_review_unchecked'].some(k=>n(k)>0n);
  return {action:attention?'attention':'reported',stripe_currency:'USD',paynet_currency:'EUR',...Object.fromEntries(fields.map(k=>[k,r[k]]))};
 }catch{return {action:'unavailable'};}
}
// In-memory alert transitions only; no writes or external notification claims.
export function paymentReportIncidentCodes(result){
  const codes=[];
  if(result.action==='unavailable')codes.push('report_unavailable');
  else if(result.action==='reconcile')codes.push('report_invalid');
  else if(result.action==='attention'){
   const keys=['stripe_ledger_mismatches','stripe_unactivated_receipts','stripe_recovery_pending','stripe_recovery_review','stripe_cancel_pending','stripe_cancel_review','paynet_pending','paynet_expired','paynet_invalid','paynet_review_open','paynet_review_unchecked'];
   for(const k of keys)if(typeof result[k]==='string'&&/^[0-9]{1,30}$/.test(result[k])&&BigInt(result[k])>0n)codes.push(k);
   if(!codes.length)codes.push('report_attention');
  }else if(result.action!=='reported')codes.push('report_invalid');
  return codes;
}
export function createPaymentReportAlerts(log){
 let previous=null;
 return result=>{
  const codes=paymentReportIncidentCodes(result);
  const signature=codes.join(',');
  if(signature===previous)return;
  const hadIssue=previous!==null&&previous!=='';
  previous=signature;
  if(codes.length)log({event:'payment_report_alert',mode:'sandbox',severity:codes.some(k=>['report_unavailable','report_invalid','stripe_ledger_mismatches','paynet_invalid'].includes(k))?'error':'warning',codes});
  else if(hadIssue)log({event:'payment_report_recovered',mode:'sandbox'});
 };
}
export async function startPaymentReportRuntime(server,{env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e)),schedule=setTimeout,cancel=clearTimeout,intervalMs=900000,incidentWriter=persistPaymentIncident}={}){
 let url;try{url=paymentReportConfig(env);}catch{log({event:'payment_report_unavailable'});return;}
 if(!url)return;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000){log({event:'payment_report_unavailable'});return;}
 const alert=createPaymentReportAlerts(log);
 let stopped=false,timer,inflight,refreshPending=false;
 const stop=()=>{stopped=true;server.removeListener('payment-report-refresh',refresh);if(timer!==undefined)cancel(timer);};
 const refresh=()=>{
  if(stopped)return;
  if(inflight){refreshPending=true;return;}
  if(timer!==undefined)cancel(timer);
  timer=schedule(tick,0);timer?.unref?.();
 };
 server.once('close',stop);
 const tick=()=>{
  if(stopped||inflight)return inflight;
  inflight=(async()=>{
   let db;
   try{
    if(!poolFactory){const {Pool}=await import('pg');poolFactory=u=>new Pool({connectionString:u,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});}
    if(stopped)return;
    db=poolFactory(url);db.on?.('error',()=>{});
    if(!await verifyPaymentReportRole(db))throw Error('Unsafe report role');
    if(stopped)return;
    const result=await readPaymentReport(db);
    if(!stopped){alert(result);log({event:'payment_report_batch',mode:'sandbox',...result});if(env.PAYMENT_INCIDENT_MODE==='sandbox')await incidentWriter(paymentReportIncidentCodes(result),{env,log});}
   }catch{if(!stopped){alert({action:'unavailable'});log({event:'payment_report_unavailable'});if(env.PAYMENT_INCIDENT_MODE==='sandbox')await incidentWriter(['report_unavailable'],{env,log});}}
   finally{if(db)try{await db.end();}catch{if(!stopped)log({event:'payment_report_close_failed'});}}
  })().finally(()=>{inflight=undefined;if(!stopped){const delay=refreshPending?0:intervalMs;refreshPending=false;timer=schedule(tick,delay);timer?.unref?.();}});
  return inflight;
 };
 log({event:'payment_report_scheduled',mode:'sandbox',intervalMs});
 server.on('payment-report-refresh',refresh);
 timer=schedule(tick,0);timer?.unref?.();
 return {stop:async()=>{stop();server.removeListener('close',stop);await inflight;}};
}
