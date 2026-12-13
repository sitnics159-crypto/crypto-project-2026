const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const sub=v=>typeof v==='string'&&/^sub_[A-Za-z0-9]+$/.test(v);
export async function cancelRefundedStripeTestSubscription({id,enabled=false,secretKey,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return 'disabled';
 if(!sub(id))return 'reconcile';
 const request=async(method)=>{
  const response=await fetcher('https://api.stripe.com/v1/subscriptions/'+id,{method,redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Stripe-Version':'2026-11-18.endive',...(method==='DELETE'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(method==='DELETE'?{body:'invoice_now=false&prorate=false'}:{}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Provider unavailable');
  return response.json();
 };
 const valid=x=>x?.object==='subscription'&&x.id===id&&x.livemode===false;
 try{
  const first=await request('GET');
  if(!valid(first))return 'reconcile';
  if(first.status==='canceled')return 'canceled';
  if(first.status!=='active'&&first.status!=='past_due'&&first.status!=='unpaid'&&first.status!=='trialing')return 'reconcile';
  const changed=await request('DELETE');
  if(!valid(changed)||changed.status!=='canceled')return 'reconcile';
  const confirmed=await request('GET');
  return valid(confirmed)&&confirmed.status==='canceled'?'canceled':'reconcile';
 }catch{return 'unavailable';}
}
export async function runStripeCancellationBatch({db,enabled=false,secretKey,limit=5,fetcher=fetch}={}){
 if(enabled!==true||!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if(!Number.isInteger(limit)||limit<1||limit>10)return {action:'blocked'};
 try{
  const {rows}=await db.query('SELECT * FROM commercial.claim_stripe_test_cancel_jobs($1)',[limit]);
  if(rows.length>limit||rows.some(r=>!uuid(r.payment_id)||!uuid(r.lease_token)||!sub(r.stripe_subscription_id)))return {action:'reconcile'};
  const results=[];
  for(const r of rows){
   const result=await cancelRefundedStripeTestSubscription({id:r.stripe_subscription_id,enabled:true,secretKey,fetcher});
   try{
    const ack=await db.query('SELECT commercial.finish_stripe_test_cancel_job($1,$2,$3) AS accepted',[r.payment_id,r.lease_token,result]);
    results.push({action:result,acknowledged:ack.rows[0]?.accepted===true});
   }catch{results.push({action:result,acknowledged:false});}
  }
  return {action:'processed',results};
 }catch{return {action:'reconcile'};}
}
