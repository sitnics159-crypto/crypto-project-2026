import {createAccountTestReservation} from './account-test-reservation.mjs';
import {createReservedStripeTestCheckout} from './stripe-test-checkout.mjs';

// The pool must be an isolated sandbox pool. Startup must verify its identity
// before enabling this adapter. No production startup wiring here.
export function createAccountTestCheckout({pool,issuer,enabled=false,secretKey,priceId,origin,fetcher=fetch}={}) {
 const reserve=createAccountTestReservation({pool,issuer,enabled});
 const checkout=createReservedStripeTestCheckout({
  db:pool,enabled,secretKey,origin,fetcher,
  catalog:{pro:{priceId,amountCents:2900,currency:'usd'}}
 });
 return async input => {
  const reservation=await reserve(input);
  return checkout(reservation);
 };
}
