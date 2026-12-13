// Report only fixed readiness codes; never emit configuration values or exception text.
export function accountReadiness(env,{webhookReady=false,identityReady=false,checkoutReady=false}={}){
 const missing=[];
 if(env.COMMERCIAL_NEON_ACCOUNT!=='true')missing.push('account_disabled');
 for(const key of ['COMMERCIAL_ACCOUNT_ORIGIN','NEON_AUTH_BASE_URL','NEON_AUTH_COOKIE_SECRET','COMMERCIAL_ACCOUNT_DATABASE_URL','STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL','STRIPE_TEST_PRO_PRICE_ID','STRIPE_TEST_CHECKOUT_WEBHOOK_SECRET','STRIPE_TEST_ACTIVATION_DATABASE_URL','STRIPE_TEST_SECRET_KEY']){
  if(typeof env[key]!=='string'||!env[key].trim())missing.push('missing_'+key.toLowerCase());
 }
 for(const key of ['STRIPE_TEST_ACCOUNT_IDENTITY_ENABLED','STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED','STRIPE_TEST_CHECKOUT_WEBHOOK_ENABLED','STRIPE_TEST_CHECKOUT_VERIFIED']){
  if(env[key]!=='true')missing.push('gate_'+key.toLowerCase());
 }
 if(!webhookReady)missing.push('webhook_not_ready');
 if(!identityReady)missing.push('identity_not_ready');
 if(!checkoutReady)missing.push('checkout_not_ready');
 return {event:'sandbox_account_readiness',mode:'sandbox',action:missing.length?'blocked':'ready',codes:missing};
}
