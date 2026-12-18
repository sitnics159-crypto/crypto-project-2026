import {pathToFileURL} from 'node:url';

const endpoint='https://crypto-project-2026-auth-sandbox.onrender.com/api/stripe/test/checkout-webhook';
const requiredEvents=['checkout.session.completed','checkout.session.async_payment_succeeded'];
const api='https://api.stripe.com/v1';

// Separate, read-only operator check. No database writes, no checkout creation,
// no gate changes, and no raw provider errors, identifiers or secrets in output.
export async function stripeSandboxPreflight(env,fetcher=fetch){
 const key=env.STRIPE_TEST_SECRET_KEY;
 const account=env.STRIPE_TEST_EXPECTED_ACCOUNT_ID;
 const price=env.STRIPE_TEST_PRO_PRICE_ID;
 const amount=env.STRIPE_TEST_EXPECTED_AMOUNT_CENTS;
 const type=env.STRIPE_TEST_EXPECTED_PRICE_TYPE;
 const codes=[];
 if(!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key??''))codes.push('invalid_test_key');
 if(!/^acct_[A-Za-z0-9]+$/.test(account??''))codes.push('missing_expected_account');
 if(!/^price_[A-Za-z0-9]+$/.test(price??''))codes.push('invalid_price_id');
 if(!/^[1-9][0-9]{0,8}$/.test(amount??''))codes.push('invalid_expected_amount');
 if(!['recurring','one_time'].includes(type))codes.push('invalid_expected_price_type');
 if(codes.length)return {ready:false,codes};
 async function get(path){
  try{
   const response=await fetcher(api+path,{method:'GET',headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!response?.ok)return null;
   return await response.json();
  }catch{return null;}
 }
 const a=await get('/account');
 if(!a||a.object!=='account'||a.id!==account)return {ready:false,codes:['account_unverified_or_mismatch']};
 const p=await get('/prices/'+price);
 if(!p||p.object!=='price'||p.id!==price||p.livemode!==false||p.active!==true||p.currency!=='usd'||p.unit_amount!==Number(amount)||p.type!==type)
  codes.push('price_unverified_or_mismatch');
 const w=await get('/webhook_endpoints?limit=100');
 if(!w||w.object!=='list'||!Array.isArray(w.data))codes.push('webhook_list_unavailable');
 else if(!w.data.some(x=>x?.object==='webhook_endpoint'&&x.livemode===false&&x.status==='enabled'&&x.url===endpoint&&Array.isArray(x.enabled_events)&&requiredEvents.every(e=>x.enabled_events.includes(e))))
  codes.push(w.has_more===true?'webhook_list_incomplete':'sandbox_webhook_missing_or_mismatch');
 return {ready:codes.length===0,codes};
}

// Run explicitly in isolated Sandbox environment only. Success is configuration
// evidence, never proof of signed delivery, settlement or reservation recovery.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await stripeSandboxPreflight(process.env);
 console.log(JSON.stringify(result));
 if(!result.ready)process.exitCode=1;
}
