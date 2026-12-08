import {openPaynetFixtureRuntime} from './paynet-fixture-startup.mjs';
// Read-only periodic offline fixture reporting. No provider calls or payment writes.
export async function startPaynetFixtureReconciliation(server,{
 env=process.env,openRuntime=openPaynetFixtureRuntime,log=e=>console.log(JSON.stringify(e)),
 intervalMs=900000,schedule=setTimeout,cancel=clearTimeout
}={}){
 if(env.PAYNET_FIXTURE_MODE!=='offline_fixture'||env.PAYNET_FIXTURE_RECONCILE_MODE!=='offline_fixture')return;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>86400000){log({event:'paynet_fixture_reconcile_unavailable'});return;}
 let stopped=false,timer,inflight;
 const stop=()=>{stopped=true;if(timer!==undefined)cancel(timer);};
 server.once('close',stop);
 const tick=()=>{
  if(stopped)return;
  inflight=(async()=>{
   let runtime;
   try{
    // Reopen and check the role every cycle. A failed connection is not retained.
    runtime=await openRuntime({env});
    if(!runtime)throw Error('Fixture runtime unavailable');
    if(stopped)return;
    const report=await runtime.reconcile();
    if(stopped)return;
    if(report.action==='reported'||report.action==='reconcile'){
     const fields=['total_orders','matched_orders','pending_orders','expired_orders','invalid_orders','matched_cents'];
     const valid=fields.every(k=>typeof report[k]==='string'&&/^(0|[1-9][0-9]{0,30})$/.test(report[k]));
     if(valid){log({event:'paynet_fixture_reconcile_batch',mode:'offline_fixture',action:report.action,currency:'EUR',...Object.fromEntries(fields.map(k=>[k,report[k]]))});return;}
    }
    log({event:'paynet_fixture_reconcile_unavailable'});
   }catch{if(!stopped)log({event:'paynet_fixture_reconcile_unavailable'});}
   finally{if(runtime)try{await runtime.close();}catch{if(!stopped)log({event:'paynet_fixture_reconcile_close_failed'});}}
  })().finally(()=>{inflight=undefined;if(!stopped){timer=schedule(tick,intervalMs);timer?.unref?.();}});
  return inflight;
 };
 log({event:'paynet_fixture_reconcile_scheduled',mode:'offline_fixture',intervalMs});
 timer=schedule(tick,0);timer?.unref?.();
 return {stop:async()=>{stop();server.removeListener('close',stop);await inflight;}};
}
