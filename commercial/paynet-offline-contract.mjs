// Internal Paynet integration contract, NOT the provider's API or webhook schema.
// No external transport, credentials, public routes, financial writes or activation.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const money=v=>Number.isSafeInteger(v)&&v>0;
export function preparePaynetOrder(order,{mode='disabled',now=Date.now()}={}){
 if(mode!=='offline_fixture')return {action:'disabled'};
 if(!Number.isSafeInteger(now)||!uuid(order?.invoiceId)||!uuid(order?.userId)||!uuid(order?.reservationKey)||!money(order?.amountCents)||order?.currency!=='EUR'||order?.status!=='pending'||!Number.isSafeInteger(order?.expiresAt)||order.expiresAt<=now)return {action:'denied'};
 return {action:'fixture_prepared',order:Object.freeze({provider:'paynet',mode:'offline_fixture',invoiceId:order.invoiceId,userId:order.userId,reservationKey:order.reservationKey,amountCents:order.amountCents,currency:'EUR',expiresAt:order.expiresAt})};
}
// Accept only synthetic normalized evidence. This function cannot authorize payment.
// A future verified transport must independently authenticate and reconcile provider evidence.
export function matchPaynetFixture(order,evidence,{mode='disabled'}={}){
 if(mode!=='offline_fixture')return {action:'disabled'};
 if(order?.mode!=='offline_fixture'||order.provider!=='paynet'||!uuid(order.invoiceId)||!uuid(order.userId)||!uuid(order.reservationKey)||!money(order.amountCents)||order.currency!=='EUR'||!Number.isSafeInteger(order.expiresAt))return {action:'denied'};
 if(evidence?.mode!=='offline_fixture'||evidence.provider!=='paynet'||evidence.status!=='paid'||!identifier(evidence.paymentId)||!identifier(evidence.eventId)||evidence.invoiceId!==order.invoiceId||evidence.reservationKey!==order.reservationKey||evidence.amountCents!==order.amountCents||evidence.currency!==order.currency||!Number.isSafeInteger(evidence.paidAt)||evidence.paidAt>order.expiresAt||evidence.paidAt<=0)return {action:'unmatched'};
 return {action:'fixture_matched',invoiceId:order.invoiceId,paymentId:evidence.paymentId,eventId:evidence.eventId,amountCents:order.amountCents,currency:order.currency};
}
// In-memory fixture only, deliberately never used for real payment deduplication.
export function createPaynetFixtureJournal(){
 const byPayment=new Map(),byEvent=new Map(),byInvoice=new Map();
 return Object.freeze({record(order,evidence,options){
  const r=matchPaynetFixture(order,evidence,options);
  if(r.action!=='fixture_matched')return r;
  const existing=byPayment.get(r.paymentId),event=byEvent.get(r.eventId),invoice=byInvoice.get(r.invoiceId);
  if(existing||event||invoice){
   if(existing&&existing===event&&existing===invoice&&existing.amountCents===r.amountCents&&existing.currency===r.currency)return {action:'fixture_duplicate'};
   return {action:'reconcile'};
  }
  const saved=Object.freeze({...r});byPayment.set(r.paymentId,saved);byEvent.set(r.eventId,saved);byInvoice.set(r.invoiceId,saved);
  return {action:'fixture_recorded'};
 },count:()=>byPayment.size});
}
