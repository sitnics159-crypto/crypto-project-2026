# Payment sandbox

Test network: Ethereum Sepolia only. No real funds, production deposit address, private keys or paid entitlements.

## Acceptance requirements

- Create server-side invoice with unique ID, expected chain, recipient, asset, integer amount in base units and expiry.
- Verify successful transaction receipt, recipient, asset, exact amount and confirmation policy against trusted RPC.
- Reject wrong network, failed transaction, underpayment, expired invoice and reused transaction hash.
- Persist invoice and transaction uniqueness atomically; repeated verification must be idempotent.
- USD subscription pricing requires an explicit quote and expiry; never equate USD with ETH.
- Test positive and negative cases using synthetic fixtures before Sepolia integration.
- Production remains disabled pending provider terms, legal review, accounting, refund policy and verified fulfillment.
