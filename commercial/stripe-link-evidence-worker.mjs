import {verifySandboxLinkPayment} from './stripe-link-confirmation.mjs';

// Internal Sandbox worker; no public route and no automatic activation.
// The caller supplies a dedicated database adapter, never browser order data.
export async function bindStripeLinkEvidence({db, enabled=false, secretKey, invoiceId, sessionId, fetcher=fetch}={}) {
 if(enabled!==true)return {action:'disabled'};
 if(!/^sk_test_[A-Za-z0-9]+$/.test(secretKey??''))return {action:'disabled'};
 if(typeof invoiceId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invoiceId)||typeof sessionId!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(sessionId))return {action:'blocked'};
 try {
  const {rows}=await db.query('SELECT * FROM commercial.read_stripe_test_link_order($1)',[invoiceId]);
  if(rows.length!==1)return {action:'blocked'};
  const r=rows[0];
  if(r.invoice_id!==invoiceId)return {action:'blocked'};
  const order={invoiceId:r.invoice_id,userId:r.user_id,reservationKey:r.reservation_key,planId:r.plan_id,amountCents:r.amount_cents,currency:r.currency,paymentLinkId:r.payment_link_id,sessionId:r.session_id,createdAt:Number(r.created_at),expiresAt:Number(r.expires_at)};
  const evidence=await verifySandboxLinkPayment({order,sessionId,secretKey,fetcher});
  if(evidence.action!=='verified_candidate')return {action:evidence.action};
  const result=await db.query('SELECT commercial.bind_verified_stripe_test_link_session($1,$2,$3,$4,$5) AS session',[evidence.userId,evidence.invoiceId,evidence.reservationKey,evidence.paymentLinkId,evidence.sessionId]);
  if(result.rows.length!==1||result.rows[0].session!==sessionId)return {action:'reconcile'};
  return {action:'bound_test_evidence',invoiceId,sessionId};
 }catch{return {action:'reconcile'};}
}
