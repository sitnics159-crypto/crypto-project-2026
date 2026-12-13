import {settleReservedEthereum} from '../commercial/live-ethereum-settlement.mjs';
export async function pollEthereum(pool, recipient, settle=settleReservedEthereum){
 const {rows}=await pool.query(`SELECT r.invoice_id FROM commercial.live_invoice_reservations r JOIN commercial.invoices i ON i.id=r.invoice_id WHERE r.channel='ethereum' AND r.asset='ETH' AND r.recipient=$1 AND i.status='pending' AND NOT EXISTS (SELECT 1 FROM commercial.live_invoice_settlements s WHERE s.invoice_id=r.invoice_id) ORDER BY r.created_at LIMIT 20`,[recipient]);
 for(const row of rows){
  try { await settle(pool,row.invoice_id); }
  catch { console.warn(JSON.stringify({event:'live_ethereum_settlement_failed'})); }
 }
}
export async function startLiveEthereumRuntime(server){
 const recipient=process.env.LIVE_ETHEREUM_RECIPIENT;
 const url=process.env.LIVE_ETHEREUM_DATABASE_URL;
 if(process.env.LIVE_ETHEREUM_MODE!=='production'||!url||!/^0x[0-9a-f]{40}$/.test(recipient??''))return;
 const {Pool}=await import('pg');
 const pool=new Pool({connectionString:url,max:2,connectionTimeoutMillis:10000,statement_timeout:15000});
 let stopped=false, timer, active;
 server.once('close',()=>{stopped=true;clearTimeout(timer);Promise.resolve(active).finally(()=>pool.end()).catch(()=>{});});
 async function tick(){
  if(stopped)return;
  try {active=pollEthereum(pool,recipient);await active;}
  catch {console.warn(JSON.stringify({event:'live_ethereum_poll_failed'}));}
  finally {if(!stopped){timer=setTimeout(tick,60000);timer.unref();}}
 }
 void tick();
}
