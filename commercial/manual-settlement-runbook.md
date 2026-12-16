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
