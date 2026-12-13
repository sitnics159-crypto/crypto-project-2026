const sandboxHosts=new Set([
 'ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech',
 'ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'
]);

// This is a configuration gate only; it does not open a connection or enable
// checkout. Installation also requires a verified webhook and identity binding.
export function accountCheckoutConfig(env) {
 if(env.STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED!=='true')return null;
 const url=new URL(env.STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL);
 const origin=new URL(env.COMMERCIAL_ACCOUNT_ORIGIN);
 if(!['postgres:','postgresql:'].includes(url.protocol)||
    !sandboxHosts.has(url.hostname)||url.username!=='stripe_checkout_worker'||
    !url.password||url.pathname!=='/neondb'||(url.port&&url.port!=='5432')||url.hash||
    origin.protocol!=='https:'||origin.origin!==env.COMMERCIAL_ACCOUNT_ORIGIN||
    !/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_SECRET_KEY??'')||
    !/^price_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_PRO_PRICE_ID??'')){
   throw Error('Invalid account Sandbox configuration');
 }
 url.search='';
 return {connectionString:url.href,origin:origin.origin,
  secretKey:env.STRIPE_TEST_SECRET_KEY,priceId:env.STRIPE_TEST_PRO_PRICE_ID};
}
