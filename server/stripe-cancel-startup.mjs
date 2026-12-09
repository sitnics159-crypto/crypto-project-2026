import {runStripeCancellationBatch} from '../commercial/stripe-cancel-worker.mjs';
export function stripeCancelConfig(env){
 if(env.STRIPE_CANCEL_MODE!=='sandbox')return null;
 const secretKey=env.STRIPE_TEST_SECRET_KEY;
 if(!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))throw Error('Invalid Sandbox key');
 const u=new URL(env.STRIPE_CANCEL_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.password||u.username!=='stripe_cancel_service'||u.pathname!=='/neondb'||!['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(u.hostname)||(u.port&&u.port!=='5432')||u.hash)throw Error('Invalid Sandbox database');
 if(env.DATABASE_URL){const p=new URL(env.DATABASE_URL);if(p.hostname.replace('-pooler.','.')===u.hostname.replace('-pooler.','.')&&p.pathname===u.pathname)throw Error('Primary database forbidden');}
 u.search='';return {url:u.href,secretKey};
}
export async function verifyCancelRole(db){
 const {rows}=await db.query(`SELECT current_user='stripe_cancel_service' AS identity,
 pg_has_role(current_user,'stripe_cancel_worker','MEMBER') AS member,
 has_function_privilege(current_user,'commercial.claim_stripe_test_cancel_jobs(integer)','EXECUTE') AS claim_ok,
 has_function_privilege(current_user,'commercial.finish_stripe_test_cancel_job(uuid,uuid,text)','EXECUTE') AS finish_ok,
 has_function_privilege(current_user,'commercial.apply_stripe_test_refund(text,text,text,integer,text)','EXECUTE') AS refund_access,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p') AND (has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT'))) AS direct_access`);
 const r=rows[0];return rows.length===1&&r.identity===true&&r.member===true&&r.claim_ok===true&&r.finish_ok===true&&r.refund_access===false&&r.elevated===false&&r.direct_access===false;
}
export async function startStripeCancelRuntime(server,{env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e)),intervalMs=900000,fetcher=fetch,startupRetryMs=60000}={}){
 let config;
 try{config=stripeCancelConfig(env);}catch{log({event:'stripe_cancel_unavailable'});return;}
 if(!config)return;
 if(!Number.isSafeInteger(startupRetryMs)||startupRetryMs<1000||startupRetryMs>900000||!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000){log({event:'stripe_cancel_unavailable'});return;}
 let stopped=false,timer,inflight,db,ending;
 const dispose=()=>{const pool=db;db=undefined;return pool?Promise.resolve().then(()=>pool.end()).catch(()=>{}):Promise.resolve();};
 const close=()=>{stopped=true;clearTimeout(timer);if(!ending)ending=Promise.resolve(inflight).catch(()=>{}).then(dispose);};
 server.once('close',close);
 try{
  if(!poolFactory){const {Pool}=await import('pg');poolFactory=url=>new Pool({connectionString:url,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});}
  if(stopped)return;
  const start=async()=>{
  if(stopped)return;
  try{
  db=poolFactory(config.url);db.on?.('error',()=>{});
  if(!await verifyCancelRole(db)){server.removeListener('close',close);await dispose();log({event:'stripe_cancel_unavailable'});return;}
  if(stopped){close();return;}
  const tick=()=>{if(stopped)return;
   inflight=runStripeCancellationBatch({db,enabled:true,secretKey:config.secretKey,fetcher}).then(r=>log({event:'stripe_cancel_batch',action:r.action,confirmed:r.results?.filter(x=>x.action==='canceled'&&x.acknowledged).length??0,unacknowledged:r.results?.filter(x=>!x.acknowledged).length??0})).catch(()=>log({event:'stripe_cancel_batch_failed'})).finally(()=>{if(!stopped){timer=setTimeout(tick,intervalMs);timer.unref?.();}});
  };
  log({event:'stripe_cancel_ready',mode:'sandbox'});timer=setTimeout(tick,0);timer.unref?.();
   }catch{
   await dispose();
   if(stopped)return;
   log({event:'stripe_cancel_startup_retry',mode:'sandbox'});
   timer=setTimeout(()=>{void start();},startupRetryMs);timer.unref?.();
  }
  };
  await start();
 }catch{server.removeListener('close',close);close();log({event:'stripe_cancel_unavailable'});}
}
