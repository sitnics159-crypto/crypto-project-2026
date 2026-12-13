// Dedicated sandbox incident journal connection; no financial writes.
export function paymentIncidentConfig(env){
 if(env.PAYMENT_REPORT_MODE!=='sandbox'||env.PAYMENT_INCIDENT_MODE!=='sandbox')return null;
 const u=new URL(env.PAYMENT_INCIDENT_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.password||u.username!=='payment_incident_service'||u.pathname!=='/neondb'||!['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(u.hostname)||(u.port&&u.port!=='5432')||u.hash)throw Error('Invalid incident database');
 if(env.DATABASE_URL){const p=new URL(env.DATABASE_URL);if(p.hostname.replace('-pooler.','.')===u.hostname.replace('-pooler.','.')&&p.pathname===u.pathname)throw Error('Primary database forbidden');}
 u.search='';return u.href;
}
export async function verifyPaymentIncidentRole(db){
 const {rows}=await db.query(`SELECT current_user='payment_incident_service' AS identity,
 pg_has_role(current_user,'payment_incident_worker','MEMBER') AS member,
 has_function_privilege(current_user,'commercial.record_payment_report_incident(text[])','EXECUTE') AS record_ok,
 has_function_privilege(current_user,'commercial.read_payment_report_incident()','EXECUTE') AS read_ok,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p','v','m','S') AND (CASE WHEN t.relkind='S' THEN has_sequence_privilege(current_user,t.oid,'USAGE,SELECT,UPDATE') ELSE has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT') END)) AS direct_access,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='commercial' AND p.prosecdef AND p.oid NOT IN ('commercial.record_payment_report_incident(text[])'::regprocedure,'commercial.read_payment_report_incident()'::regprocedure) AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS other_definer`);
 const r=rows[0];return rows.length===1&&r.identity===true&&r.member===true&&r.record_ok===true&&r.read_ok===true&&r.elevated===false&&r.direct_access===false&&r.other_definer===false;
}
export async function persistPaymentIncident(codes,{env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e))}={}){
 let db;
 try{
  const url=paymentIncidentConfig(env);if(!url)return;
  if(!poolFactory){const {Pool}=await import('pg');poolFactory=u=>new Pool({connectionString:u,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});}
  db=poolFactory(url);db.on?.('error',()=>{});
  if(!await verifyPaymentIncidentRole(db))throw Error('Unsafe incident role');
  const {rows}=await db.query('SELECT * FROM commercial.record_payment_report_incident($1::text[])',[codes]);
  const r=rows[0];
  if(rows.length!==1||!['alert','recovered','unchanged'].includes(r.action)||!(r.incident_id===null&&r.action==='unchanged'||typeof r.incident_id==='string'&&/^[1-9][0-9]{0,18}$/.test(r.incident_id)))throw Error('Invalid incident result');
  log({event:'payment_incident_persisted',mode:'sandbox',action:r.action,incident_id:r.incident_id});
  return r.action;
 }catch{log({event:'payment_incident_unavailable',mode:'sandbox'});return 'unavailable';}
 finally{if(db)try{await db.end();}catch{log({event:'payment_incident_close_failed',mode:'sandbox'});}}
}
