import {runStripeRecoveryBatch} from '../commercial/stripe-recovery-scheduler.mjs';
import {runStripeActivationBatch} from '../commercial/stripe-link-activation-worker.mjs';

// Explicit Sandbox opt-in; never fall back to DATABASE_URL or live credentials.
export function stripeRecoveryConfig(env){
 if(env.STRIPE_LINK_RECOVERY_MODE!=='sandbox')return null;
 // Reuse the existing explicitly test-scoped server credential when no dedicated key is set.
 const secretKey=env.STRIPE_LINK_RECOVERY_TEST_SECRET_KEY??env.STRIPE_TEST_SECRET_KEY;
 if(!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))throw Error('Invalid Sandbox configuration');
 const parse=value=>{
  const u=new URL(value);
  if(!['postgres:','postgresql:'].includes(u.protocol)||!u.username||!u.password||!u.hostname||!u.pathname.slice(1))throw Error('Invalid database configuration');
  for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl','uselibpqcompat','options'])u.searchParams.delete(k);
  return u;
 };
 const recovery=parse(env.STRIPE_LINK_RECOVERY_DATABASE_URL),activation=parse(env.STRIPE_LINK_ACTIVATION_DATABASE_URL);
 if(recovery.hostname!==activation.hostname||recovery.port!==activation.port||recovery.pathname!==activation.pathname||recovery.username===activation.username)throw Error('Separate roles on same Sandbox database required');
 if(env.DATABASE_URL){
  const primary=new URL(env.DATABASE_URL);
  // Reject same host/database even when the credentials differ.
  if(primary.hostname.replace('-pooler.','.')===recovery.hostname.replace('-pooler.','.')&&primary.pathname===recovery.pathname)throw Error('Isolated Sandbox database required');
 }
 return {secretKey,recoveryUrl:recovery.toString(),activationUrl:activation.toString()};
}
const checks={
 recovery:{role:'stripe_link_verification_worker',other:'stripe_link_activation_worker',allowed:'commercial.claim_stripe_test_recovery_jobs(integer)',denied:'commercial.activate_reverified_stripe_test_link(uuid,uuid,uuid,text,text,text,text,text,text,text,bigint,integer,text)'},
 activation:{role:'stripe_link_activation_worker',other:'stripe_link_verification_worker',allowed:'commercial.list_stripe_test_activation_candidates(uuid,integer)',denied:'commercial.claim_stripe_test_recovery_jobs(integer)'}
};
export async function verifyStripeWorkerRole(db,kind){
 const c=checks[kind];
 if(!c)throw Error('Invalid role type');
 const {rows}=await db.query(`SELECT pg_has_role(current_user,$1,'MEMBER') AS member,
 pg_has_role(current_user,$2,'MEMBER') AS other,
 has_function_privilege(current_user,$3,'EXECUTE') AS allowed,
 has_function_privilege(current_user,$4,'EXECUTE') AS denied,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p') AND
 (has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT'))) AS direct_access`,[c.role,c.other,c.allowed,c.denied]);
 const r=rows[0];
 return rows.length===1&&r.member===true&&r.other===false&&r.allowed===true&&r.denied===false&&r.elevated===false&&r.direct_access===false;
}
// No migrations, external writes or public routes. Schedule only after both
// least-privilege database probes succeed. Logs contain counts, never IDs/keys.
export async function startStripeLinkRecoveryRuntime(server,{env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e)),intervalMs=900000,fetcher=fetch}={}){
 let config;
 try{config=stripeRecoveryConfig(env);}catch{log({event:'stripe_link_recovery_unavailable'});return;}
 if(!config)return;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000){log({event:'stripe_link_recovery_unavailable'});return;}
 let stopped=false,timer,inflight,recovery,activation,cursor=null;
 const close=()=>{
  stopped=true;clearTimeout(timer);
  Promise.resolve(inflight).catch(()=>{}).finally(()=>Promise.allSettled([recovery?.end(),activation?.end()]));
 };
 server.once('close',close);
 try{
  if(!poolFactory){const {Pool}=await import('pg');poolFactory=url=>new Pool({connectionString:url,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});}
  if(stopped)return;
  recovery=poolFactory(config.recoveryUrl);activation=poolFactory(config.activationUrl);
  recovery.on?.('error',()=>{});activation.on?.('error',()=>{});
  if(!await verifyStripeWorkerRole(recovery,'recovery')||!await verifyStripeWorkerRole(activation,'activation'))throw Error('Role boundary');
  if(stopped){close();return;}
  const tick=()=>{
   if(stopped)return;
   inflight=(async()=>{
    const recovered=await runStripeRecoveryBatch({db:recovery,enabled:true,secretKey:config.secretKey,fetcher});
    if(stopped)return;
    const activated=await runStripeActivationBatch({db:activation,enabled:true,secretKey:config.secretKey,fetcher,after:cursor});
    if(activated.action==='processed')cursor=activated.nextCursor;
    log({event:'stripe_link_recovery_batch',recovery:recovered.action,activation:activated.action,recovered:recovered.results?.filter(r=>r.acknowledged&&['recorded','duplicate'].includes(r.action)).length??0,activated:activated.results?.filter(r=>r.action==='activated').length??0});
   })().catch(()=>log({event:'stripe_link_recovery_batch_failed'})).finally(()=>{if(!stopped){timer=setTimeout(tick,intervalMs);timer.unref?.();}});
  };
  log({event:'stripe_link_recovery_ready',mode:'sandbox'});
  timer=setTimeout(tick,0);timer.unref?.();
 }catch{server.removeListener('close',close);close();log({event:'stripe_link_recovery_unavailable'});}
}
