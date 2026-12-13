import {createStripeTestCheckout} from './stripe-test-checkout.mjs';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// Supply only the dedicated, isolated stripe_checkout_worker pool.
export function createAccountCheckoutWorker({db,issuer,enabled=false,secretKey,priceId,origin,fetcher=fetch,timed=false}={}){
 if(typeof db?.query!=='function'||typeof issuer!=='string'||!issuer||issuer.length>512)throw Error('Invalid checkout worker configuration');
 const checkout=createStripeTestCheckout({enabled,secretKey,origin,fetcher,catalog:{pro:{priceId,amountCents:2900,currency:'usd'}}});
 return async({subject,planId,amountCents,currency}={})=>{
  if(typeof subject!=='string'||!subject||subject.length>255||planId!=='pro'||amountCents!==2900||currency!=='usd')throw Error('Invalid test order');
  const result=await db.query(timed?'SELECT * FROM commercial.reserve_timed_stripe_test_order($1,$2)':'SELECT * FROM commercial.reserve_account_stripe_test_order($1,$2)',[issuer,subject]);
  const row=result.rows[0];
  if(result.rowCount!==1||!uuid(row?.user_id)||!uuid(row?.invoice_id)||!uuid(row?.reservation_key))throw Error('Invalid test reservation');
  const sessionExpiresAt=timed?Number(row.session_expires_at):undefined;
  if(timed&&(!Number.isSafeInteger(sessionExpiresAt)||sessionExpiresAt<=Math.floor(Date.now()/1000)))throw Error('Checkout reconciliation required');
  const session=await checkout({invoiceId:row.invoice_id,reservationKey:row.reservation_key,planId:'pro',amountCents:2900,currency:'usd',sessionExpiresAt});
  const saved=await db.query('SELECT commercial.record_account_stripe_test_session($1,$2,$3,$4) AS session_id',[row.user_id,row.invoice_id,row.reservation_key,session.id]);
  if(saved.rowCount!==1||saved.rows[0]?.session_id!==session.id)throw Error('Test session not persisted');
  return session;
 };
}
