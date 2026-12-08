// Separate offline review recheck worker. No payment or subscription operations.
export function paynetRecheckConfig(env){
 if(env.PAYNET_FIXTURE_MODE!=='offline_fixture'||env.PAYNET_FIXTURE_RECHECK_MODE!=='offline_fixture')return null;
 const u=new URL(env.PAYNET_FIXTURE_RECHECK_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.password||u.username!=='paynet_fixture_recheck_service'||u.pathname!=='/neondb'||!['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(u.hostname)||(u.port&&u.port!=='5432')||u.hash)throw Error('Invalid recheck database');
 if(env.DATABASE_URL){const p=new URL(env.DATABASE_URL);if(p.hostname.replace('-pooler.','.')===u.hostname.replace('-pooler.','.')&&p.pathname===u.pathname)throw Error('Primary database forbidden');}
 u.search='';return u.href;
}
export async function verifyPaynetRecheckRole(db){
 const {rows}=await db.query(`SELECT current_user='paynet_fixture_recheck_service' AS identity,
 pg_has_role(current_user,'paynet_fixture_recheck_worker','MEMBER') AS member,
 has_function_privilege(current_user,'commercial.recheck_paynet_fixture_review(integer)','EXECUTE') AS recheck_ok,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p') AND (has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT'))) AS direct_access,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='commercial' AND p.prosecdef AND p.oid!='commercial.recheck_paynet_fixture_review(integer)'::regprocedure AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS other_definer`);
 const r=rows[0];return rows.length===1&&r.identity===true&&r.member===true&&r.recheck_ok===true&&r.elevated===false&&r.direct_access===false&&r.other_definer===false;
}
export async function recheckPaynetFixtures(db){
 try{
  const {rows}=await db.query('SELECT * FROM commercial.recheck_paynet_fixture_review($1)',[100]);
  const r=rows[0],integer=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(v);
  if(rows.length!==1||!integer(r.checked_cases)||!integer(r.matched_cases)||!integer(r.open_cases)||BigInt(r.checked_cases)>100n||BigInt(r.checked_cases)!==BigInt(r.matched_cases)+BigInt(r.open_cases))return {action:'reconcile'};
  return {action:'checked',checked_cases:r.checked_cases,matched_cases:r.matched_cases,open_cases:r.open_cases};
 }catch{return {action:'unavailable'};}
}
export async function startPaynetRecheckRuntime(server,{env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e)),schedule=setTimeout,cancel=clearTimeout,intervalMs=900000}={}){
 let url;try{url=paynetRecheckConfig(env);}catch{log({event:'paynet_fixture_recheck_unavailable'});return;}
 if(!url)return;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000){log({event:'paynet_fixture_recheck_unavailable'});return;}
 let stopped=false,timer,inflight;
 const stop=()=>{stopped=true;if(timer!==undefined)cancel(timer);};
 server.once('close',stop);
 const tick=()=>{
  if(stopped)return;
  inflight=(async()=>{
   let db;
   try{
    if(!poolFactory){const {Pool}=await import('pg');poolFactory=u=>new Pool({connectionString:u,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});}
    if(stopped)return;
    db=poolFactory(url);db.on?.('error',()=>{});
    if(!await verifyPaynetRecheckRole(db))throw Error('Unsafe recheck role');
    if(stopped)return;
    const result=await recheckPaynetFixtures(db);
    if(!stopped){
     log({event:'paynet_fixture_recheck_batch',mode:'offline_fixture',...result});
     if(result.action==='checked'&&BigInt(result.matched_cases)>0n)server.emit('payment-report-refresh');
    }
   }catch{if(!stopped)log({event:'paynet_fixture_recheck_unavailable'});}
   finally{if(db)try{await db.end();}catch{if(!stopped)log({event:'paynet_fixture_recheck_close_failed'});}}
  })().finally(()=>{inflight=undefined;if(!stopped){timer=schedule(tick,intervalMs);timer?.unref?.();}});
  return inflight;
 };
 log({event:'paynet_fixture_recheck_scheduled',mode:'offline_fixture',intervalMs});
 timer=schedule(tick,0);timer?.unref?.();
 return {stop:async()=>{stop();server.removeListener('close',stop);await inflight;}};
}
