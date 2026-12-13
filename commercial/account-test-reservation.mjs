// Sandbox only. The issuer is trusted configuration and subject comes from
// the verified account session. Supply an isolated database pool only.
export function createAccountTestReservation({pool, issuer, enabled = false} = {}) {
 if (enabled !== true || typeof pool?.connect !== 'function' ||
     typeof issuer !== 'string' || !issuer || issuer.length > 512) throw Error('Test reservation disabled');
 return async ({subject, planId, amountCents, currency} = {}) => {
  if (typeof subject !== 'string' || !subject || subject.length > 255 ||
      planId !== 'pro' || amountCents !== 2900 || currency !== 'usd') throw Error('Invalid test order');
  const db = await pool.connect();
  let discard = false;
  try {
   await db.query('BEGIN');
   // Serialize checkout for this commercial user, including concurrent retries.
   const {rows: [owner]} = await db.query(`
    SELECT u.id FROM commercial.neon_identities i
    JOIN commercial.users u ON u.id=i.user_id
    WHERE i.issuer=$1 AND i.subject=$2 FOR UPDATE OF u
   `, [issuer, subject]);
   if (!owner) throw Error('Unbound account');
   const active = await db.query("SELECT 1 FROM commercial.subscriptions WHERE user_id=$1 AND status='active'", [owner.id]);
   if (active.rowCount) throw Error('Existing subscription');
   const existing = await db.query(`
    SELECT i.id,i.plan_id,i.amount_cents,i.currency,
           i.expires_at>clock_timestamp() AS valid,
           a.provider,a.method,a.status,a.idempotency_key
    FROM commercial.invoices i LEFT JOIN commercial.checkout_attempts a ON a.invoice_id=i.id
    WHERE i.user_id=$1 AND i.status='pending'
   `, [owner.id]);
   let invoiceId, reservationKey;
   if (existing.rowCount) {
    const row = existing.rows[0];
    // Never replace an ambiguous or expired reservation automatically.
    if (existing.rowCount !== 1 || !row.valid || row.plan_id !== 'pro' ||
        row.amount_cents !== 2900 || row.currency !== 'USD' || row.provider !== 'stripe' ||
        row.method !== 'card' || !['created','pending'].includes(row.status) ||
        !row.idempotency_key) throw Error('Checkout reconciliation required');
    invoiceId = row.id;
    reservationKey = row.idempotency_key;
   } else {
    const order = await db.query(`
     INSERT INTO commercial.invoices(user_id,plan_id,amount_cents,currency,expires_at)
     VALUES($1,'pro',2900,'USD',clock_timestamp()+interval '1 hour') RETURNING id
    `, [owner.id]);
    invoiceId = order.rows[0].id;
    const attempt = await db.query(`
     INSERT INTO commercial.checkout_attempts(invoice_id,provider,method)
     VALUES($1,'stripe','card') RETURNING idempotency_key
    `, [invoiceId]);
    reservationKey = attempt.rows[0].idempotency_key;
   }
   await db.query('COMMIT');
   return {userId: owner.id, invoiceId, reservationKey};
  } catch (error) {
   discard = true;
   await db.query('ROLLBACK').catch(()=>{});
   throw error;
  } finally { db.release(discard); }
 };
}
