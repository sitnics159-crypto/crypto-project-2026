# Manual order: payment request and verification checklist

This flow is manual and has no automatic debit. A pending order is not a payment, receipt, subscription activation or revenue. Do not use the owner's control order as paid evidence.

## Payment request draft

- Order ID: use the exact ID from the signed-in customer's pending order.
- Plan, amount, currency: use the pending order in the database (Basic USD 9; Pro USD 29; Business USD 99 per month).
- Validity: use the order's expiry; do not change the amount or promise a completed subscription.
- Customer-facing note: «Оплата после согласования реквизитов; автоматических списаний нет. Тариф активируется после проверки фактического поступления.»
- Merchant details, invoice/tax fields and payment method: leave unset until owner verifies the legal merchant identity, channel authorization and any required invoicing information. Do not publish the owner's personal payment details or crypto addresses as commercial payment instructions. This draft is not a tax invoice.

## Manual verification by authorized operator

1. Independently verify a real credited bank transfer or licensed payment provider transaction using its official record, not a screenshot or customer assertion alone. Match order ID, exact USD amount, actual credited timestamp inside validity, unique provider/bank reference and intended merchant. If missing, conflicting or another currency, stop for review.
2. Read order and current subscription; no charge, balance change, fabricated proof or test settlement in production. Obtain owner approval for the specific actual settlement. Use parameterized SQL only via authorized operator, never browser role or publicly exposed route.
3. Apply reviewed migration separately with explicit approval. It only permits replacing active Free during settlement, leaves active paid plans blocked, and retains restricted execution. A successful settlement cancels Free and activates paid plan atomically. If payment reference is reused or evidence invalid, transaction rolls back. Identical repeated confirmation returns the existing subscription ID.
4. Verify settlement count/reference, active plan and absence of duplicates. Record income only after independent real evidence and accounting reconciliation, not merely an order or test.

The migration does not enable any payment rail, send invoices, create payment evidence, grant settlement access to Render or book revenue. The integration test uses fabricated evidence only on disposable CI PostgreSQL.

## Atomic USD ledger migration v2 (pending review)

Use `manual-usd-ledger-atomic-v2.sql` only, replacing the earlier compatibility-only proposal. This is not a payment rail integration. Review and test in a disposable database before requesting explicit production approval. The migration refuses pre-existing manual settlements until reconciled, and disables the old settlement entry point.

Existing orders (including the control order) and new orders default to `live_payment_approved=false`. Never mark a synthetic/control order as live. Only the database owner or a separately authorized operator may approve a **new genuine order** after independently checking a completed transfer, exact USD amount and timestamp, intended recipient, and unique external evidence. Record the approval with a parameterized, order-specific operation; never grant the frontend workers table or settlement access. An operator should record this approval and call the seven-argument settlement in the same database transaction, rolling back on any failure. No actual payment or settlement is permitted solely for testing production.

The new entry point takes the order UUID, channel, provider/bank transaction reference (8–160 chars), exact cents, actual paid timestamp, verified recipient identifier (no sensitive account details in logs), and evidence reference (not payment credentials). The receipt, subscription and settlement linkage commit atomically. An exact retry returns the same subscription; conflicting evidence and duplicate transactions fail closed. USD amounts are now supported by the owner finance totals reader and dashboard. Test only on disposable CI PostgreSQL.

Do not mark gross receipts as net profit. Expense reconciliation and the agreed 49%/51% net-profit allocation are a separate control; do not distribute money automatically. Production activation also requires approved merchant details/payment channel, user-level access tests, latest CI results, owner permission for migration, and verification on Render. No live traffic or payment has been enabled by this PR.

## Expired paid subscription follow-up (v3)

After the atomic v2 migration, `manual-usd-expired-subscription-v3.sql` reconciles the mismatch where an expired paid subscription retains status active and the order API permits renewal but settlement refuses it. Apply only after isolated CI passes and explicit owner approval. No data is changed during installation. Only during an approved, verified USD settlement is the expired paid subscription marked expired atomically with the receipt, new subscription and settlement. An unexpired paid subscription remains blocked. No automatic renewal charge, notification send, or payout is added. Do not send an activation confirmation before the settlement commits and the active subscription is independently verified; a pending order must never be described as paid. Notification delivery still requires a separately verified channel and deduplication.
