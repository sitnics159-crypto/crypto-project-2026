# International payment architecture

Status: design only; production payments disabled.

Target market excludes Moldova. Merchant domicile and beneficial ownership must be disclosed accurately and independently checked for provider eligibility; no geographic bypass.

Candidates (not approved): Stripe, Paddle, PayPal, Adyen, Checkout.com. Google Pay is a wallet/payment method through a compatible processor, not a substitute for acquiring or settlement. maib is excluded.

## Payment safety contract

- Persist one checkout attempt per invoice before contacting a provider; enforce database uniqueness and transactional locking.
- Use a stable provider idempotency key for retries of the same request. Verify provider-specific semantics and retention before enabling.
- On timeout or unknown outcome, reconcile with the original provider; never automatically fail over to another provider while the outcome is unknown.
- Verify webhook signatures against raw request bytes, deduplicate event IDs and provider payment IDs, and validate merchant, invoice, amount and currency against server-side records.
- Activate subscription and record ledger entries atomically once. Handle refunds and disputes as separate audited events.
- Use hosted checkout; never store card details. Keep credentials in a secret store.
- Require sandbox tests for concurrent requests, lost responses, duplicate and reordered callbacks, invalid signatures, and recovery before production approval.

## Financial policy

Approved distributable net profit after taxes and obligatory expenses: 49% owner, 51% project development. Fractional cents remain with the project. Separate personal and project accounting; no separate developer allocation. No distribution on losses. Revenue targets: USD 1500 first commercial month, USD 6500 sixth commercial month.

## Release gates

Verify merchant jurisdiction, business eligibility for public blockchain analytics, provider contract, settlement, tax and refund obligations, Google Pay compatibility, sandbox credentials and tests. No live charge or automatic provider failover until verified. Stable production branch remains unchanged.
