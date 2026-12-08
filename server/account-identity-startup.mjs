import {createSandboxIdentityBinder} from '../commercial/sandbox-identity.mjs';
const issuer='https://ep-winter-wind-bgurmbsv.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const hosts=new Set(['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech']);
const identityCodes=new Set(['checkout_url_invalid','auth_issuer_not_sandbox','account_database_not_sandbox','identity_permissions_invalid','identity_database_auth_failed','identity_database_unavailable','identity_startup_failed']);
class IdentityStartupError extends Error {
 constructor(code){super(code);this.code=code;}
}
export function identityFailureCode(error){
 if(error instanceof IdentityStartupError&&identityCodes.has(error.code))return error.code;
 if(error?.code==='28P01'||error?.code==='28000')return 'identity_database_auth_failed';
 return 'identity_startup_failed';
}
export function identityConfig(env,authIssuer,accountDatabase){
 if(env.STRIPE_TEST_ACCOUNT_IDENTITY_ENABLED!=='true')return null;
 let url;
 try {url=new URL(env.STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL);} catch {throw new IdentityStartupError('checkout_url_invalid');}
 if(authIssuer!==issuer)throw new IdentityStartupError('auth_issuer_not_sandbox');
 if(!hosts.has(accountDatabase?.hostname)||accountDatabase?.pathname!=='/neondb')throw new IdentityStartupError('account_database_not_sandbox');
 if(!hosts.has(url.hostname)||!['postgres:','postgresql:'].includes(url.protocol)||url.username!=='stripe_checkout_worker'||
 !url.password||url.pathname!=='/neondb'||(url.port&&url.port!=='5432')||url.hash)throw new IdentityStartupError('checkout_url_invalid');
 url.search='';
 return {connectionString:url.href,authIssuer};
}
export async function installAccountIdentity(env,server,authIssuer,accountDatabase){
 const config=identityConfig(env,authIssuer,accountDatabase);
 if(!config)return undefined;
 const {Pool}=await import('pg');
 const db=new Pool({connectionString:config.connectionString,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
 db.on('error',()=>{});
 try{
 const {rows:[p]}=await db.query(`SELECT current_user AS role,
 has_function_privilege(current_user,'commercial.bind_verified_sandbox_identity(text,text)','EXECUTE') AS bind_ok,
 has_any_column_privilege(current_user,'commercial.neon_identities','INSERT,UPDATE') AS identity_write,
 has_any_column_privilege(current_user,'commercial.users','INSERT,UPDATE') AS user_write,
 has_any_column_privilege(current_user,'commercial.subscriptions','INSERT,UPDATE') AS subscription_write,
 has_function_privilege(current_user,'commercial.activate_stripe_test_receipt(uuid)','EXECUTE') AS activate_ok`);
 if(p?.role!=='stripe_checkout_worker'||p.bind_ok!==true||p.identity_write!==false||p.user_write!==false||p.subscription_write!==false||p.activate_ok!==false)throw new IdentityStartupError('identity_permissions_invalid');
 const bind=createSandboxIdentityBinder({enabled:true,authIssuer,db});
 server.once('close',()=>{void db.end();});
 return bind;
 }catch(error){await db.end();if(error instanceof IdentityStartupError)throw error;throw new IdentityStartupError(error?.code==='28P01'||error?.code==='28000'?'identity_database_auth_failed':'identity_database_unavailable');}
}
