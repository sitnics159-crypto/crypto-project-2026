import { createHash } from 'node:crypto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash = /^0x[0-9a-f]{64}$/;
const sku = 'ethereum-mainnet-research-pilot-v1';

// Operator-only helper. Never wire to a public API or the read-only finance role.
// The inquiry ID is also the existing report_orders primary key: no schema change.
export async function registerReportOrder(db, { inquiry, customerId, expiresAt, operatorApproved } = {}) {
  if (operatorApproved !== true || typeof customerId !== 'string' || !uuid.test(customerId) ||
      !inquiry || inquiry.version !== 'pilot-inquiry-v1' || inquiry.sku !== sku ||
      inquiry.network !== 'Ethereum Mainnet' || inquiry.status !== 'inquiry_only' ||
      inquiry.paymentEnabled !== false || inquiry.deliveryAuthorized !== false ||
      inquiry.quotedAmountCents !== 4900 || inquiry.currency !== 'USD' ||
      typeof inquiry.inquiryId !== 'string' || !uuid.test(inquiry.inquiryId) ||
      !Array.isArray(inquiry.hashes) || inquiry.hashes.length < 1 || inquiry.hashes.length > 20 ||
      inquiry.hashes.some(h => typeof h !== 'string' || !hash.test(h)) ||
      new Set(inquiry.hashes).size !== inquiry.hashes.length ||
      typeof expiresAt !== 'string' || !Number.isFinite(Date.parse(expiresAt)) ||
      new Date(expiresAt).toISOString() !== expiresAt) throw new Error('Invalid or unapproved report registration');

  const hashes = [...inquiry.hashes];
  const digest = createHash('sha256').update(JSON.stringify({sku,network:'Ethereum Mainnet',hashes})).digest('hex');
  if (inquiry.scopeSha256 !== digest) throw new Error('Invalid report inquiry scope');

  const id = inquiry.inquiryId;
  const params = [id, customerId, hashes, expiresAt];
  const inserted = await db.query(
    `INSERT INTO commercial.report_orders (id,user_id,hashes,created_at,expires_at)
     SELECT $1::uuid,$2::uuid,$3::text[],statement_timestamp(),$4::timestamptz
     WHERE $4::timestamptz > statement_timestamp()
     ON CONFLICT (id) DO NOTHING RETURNING id::text AS id`, params);
  if (!Array.isArray(inserted.rows) || inserted.rows.length > 1) throw new Error('Invalid report registration result');
  if (inserted.rows.length === 1) {
    if (inserted.rows[0]?.id !== id) throw new Error('Invalid report registration result');
    return { id, created: true };
  }

  // Separate statement sees the winning insert after an ON CONFLICT wait in
  // READ COMMITTED. A replay after expiry still returns the existing order.
  const found = await db.query(
    `SELECT id::text AS id,
      (user_id=$2::uuid AND hashes=$3::text[] AND expires_at=$4::timestamptz
        AND amount_cents=4900 AND currency='USD') AS same_request
     FROM commercial.report_orders WHERE id=$1::uuid`, params);
  if (!Array.isArray(found.rows) || found.rows.length !== 1 ||
      found.rows[0]?.id !== id || found.rows[0]?.same_request !== true)
    throw new Error('Expired or conflicting report registration');
  return { id, created: false };
}
