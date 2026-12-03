import {normalizeReceipt} from './dual-channel-receipts.mjs';
// Internal only. No public endpoint or payment activation.
export async function installReceiptInbox(db) {
  await db.query(`CREATE SCHEMA IF NOT EXISTS commercial_receipts`);
  await db.query(`CREATE TABLE IF NOT EXISTS commercial_receipts.inbox (
    receipt_key text PRIMARY KEY, channel text NOT NULL CHECK(channel IN ('paynet','ethereum','ton')),
    currency text NOT NULL, amount numeric(36,0) NOT NULL CHECK(amount > 0),
    status text NOT NULL DEFAULT 'unverified' CHECK(status = 'unverified'),
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(`ALTER TABLE commercial_receipts.inbox DROP CONSTRAINT IF EXISTS inbox_channel_check, ADD CONSTRAINT inbox_channel_check CHECK(channel IN ('paynet','ethereum','ton'))`);
}
export async function recordReceipt(db,input) {
  const r=normalizeReceipt(input);
  const result=await db.query(`INSERT INTO commercial_receipts.inbox(receipt_key,channel,currency,amount)
    VALUES($1,$2,$3,$4)
    ON CONFLICT(receipt_key) DO UPDATE SET receipt_key=EXCLUDED.receipt_key
    WHERE inbox.channel=EXCLUDED.channel AND inbox.currency=EXCLUDED.currency AND inbox.amount=EXCLUDED.amount
    RETURNING receipt_key,channel,currency,amount::text,status`,[r.key,r.channel,r.currency,r.amount]);
  if(result.rowCount!==1) throw new Error('Conflicting receipt');
  return result.rows[0];
}
