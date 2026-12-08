// Offline aggregate report. No provider calls, customer IDs, payment writes or entitlements.
const keys=['total_orders','matched_orders','pending_orders','expired_orders','invalid_orders','matched_cents'];
const integer=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,30})$/.test(v);
export async function readPaynetFixtureReport(db){
 try{
  const r=await db.query('SELECT * FROM commercial.reconcile_paynet_fixtures()');
  if(r.rows?.length!==1)return {action:'unavailable'};
  const row=r.rows[0];
  if(!keys.every(k=>integer(row[k])))return {action:'unavailable'};
  if(BigInt(row.total_orders)!==BigInt(row.matched_orders)+BigInt(row.pending_orders)+BigInt(row.expired_orders)+BigInt(row.invalid_orders))return {action:'reconcile'};
  if((BigInt(row.matched_orders)===0n)!==(BigInt(row.matched_cents)===0n)||BigInt(row.matched_cents)<BigInt(row.matched_orders))return {action:'reconcile'};
  return {action:row.invalid_orders==='0'?'reported':'reconcile',currency:'EUR',mode:'offline_fixture',...Object.fromEntries(keys.map(k=>[k,row[k]]))};
 }catch{return {action:'unavailable'};}
}
