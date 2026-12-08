// Separate offline review collector. No payment or subscription operations.
export function paynetReviewConfig(env){
 if(env.PAYNET_FIXTURE_MODE!=='offline_fixture'||env.PAYNET_FIXTURE_REVIEW_MODE!=='offline_fixture')return null;
 const u=new URL(env.PAYNET_FIXTURE_REVIEW_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.password||u.username!=='paynet_fixture_review_service'||u.pathname!=='/neondb'||!['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(u.hostname)||(u.port&&u.port!=='5432')||u.hash)throw Error('Invalid review database');
 if(env.DATABASE_URL){const p=new URL(env.DATABASE_URL);if(p.hostname.replace('-pooler.','.')===u.hostname.replace('-pooler.','.')&&p.pathname===u.pathname)throw Error('Primary database forbidden');}
 u.search='';return u.href;
}
export async function verifyPaynetReviewRole(db){
 const {rows}=await db.query(`SELECT current_user='paynet_fixture_review_service' AS identity,
 pg_has_role(current_user,'paynet_fixture_review_worker','MEMBER') AS member,
 has_function_privilege(current_user,'commercial.collect_paynet_fixture_review(integer)','EXECUTE') AS collect_ok,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p') AND (has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT'))) AS direct_access,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='commercial' AND p.prosecdef AND p.oid!='commercial.collect_paynet_fixture_review(integer)'::regprocedure AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS other_definer`);
 const r=rows[0];return rows.length===1&&r.identity===true&&r.member===true&&r.collect_ok===true&&r.elevated===false&&r.direct_access===false&&r.other_definer===false;
}
export async function collectPaynetReview(db){
 try{
  const {rows}=await db.query('SELECT * FROM commercial.collect_paynet_fixture_review($1)',[100]);
  const r=rows[0],integer=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(v);
  if(rows.length!==1||!integer(r.new_cases)||!integer(r.total_cases)||BigInt(r.new_cases)>100n||BigInt(r.new_cases)>BigInt(r.total_cases))return {action:'reconcile'};
  return {action:'collected',new_cases:r.new_cases,total_cases:r.total_cases};
 }catch{return {action:'unavailable'};}
}
export async function startPaynetReviewRuntime(server,{env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e)),schedule=setTimeout,cancel=clearTimeout,intervalMs=900000}={}){
 let url;try{url=paynetReviewConfig(env);}catch{log({event:'paynet_fixture_review_unavailable'});return;}
 if(!url)return;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000){log({event:'paynet_fixture_review_unavailable'});return;}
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
    if(!await verifyPaynetReviewRole(db))throw Error('Unsafe review role');
    if(stopped)return;
    const result=await collectPaynetReview(db);
    if(!stopped)log({event:'paynet_fixture_review_batch',mode:'offline_fixture',...result});
   }catch{if(!stopped)log({event:'paynet_fixture_review_unavailable'});}
   finally{if(db)try{await db.end();}catch{if(!stopped)log({event:'paynet_fixture_review_close_failed'});}}
  })().finally(()=>{inflight=undefined;if(!stopped){timer=schedule(tick,intervalMs);timer?.unref?.();}});
  return inflight;
 };
 log({event:'paynet_fixture_review_scheduled',mode:'offline_fixture',intervalMs});
 timer=schedule(tick,0);timer?.unref?.();
 return {stop:async()=>{stop();server.removeListener('close',stop);await inflight;}};
}
