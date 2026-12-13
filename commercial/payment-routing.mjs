// Pure routing policy; no network calls or live charging.
const providers = new Set(['stripe','paddle','paypal','adyen','checkout']);
export function routePayment({invoiceId,provider,method='card',country,attempt=null}) {
 if(typeof invoiceId!=='string'||!invoiceId.trim()) throw new Error('Invalid invoice');
 if(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)||country==='MD') throw new Error('Market unavailable');
 if(!providers.has(provider)||!['card','google_pay'].includes(method)) throw new Error('Unsupported route');
 if(attempt!==null) {
  if(attempt.invoiceId!==invoiceId||!providers.has(attempt.provider)) throw new Error('Invalid attempt');
  if(attempt.status==='paid') return {action:'already_paid',provider:attempt.provider};
  if(['pending','unknown','created'].includes(attempt.status)) return {action:'reconcile',provider:attempt.provider};
  return {action:'manual_review',provider:attempt.provider};
 }
 return {action:'prepare_sandbox',provider,method,invoiceId};
}
