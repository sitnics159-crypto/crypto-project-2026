# Crypto Projects 2027 — PayPal Sandbox preflight (P0)

Scope: isolated authentication diagnostic only. Not a wallet balance, payment acceptance, withdrawal, or evidence of production eligibility. No existing wallet/auth routes, Render settings, Neon schema, Stripe config, or blockchain integrations are changed.

- PayPal documents sending, receiving and withdrawal for Moldova: https://developer.paypal.com/payouts/supported-features
- Payouts recipients are PayPal account identifiers, not arbitrary debit cards: https://developer.paypal.com/payouts/overview/
- Paynet Business advertises an MDL account; USD settlement without FX is not established: https://paynet.md/en/news/details/ecosistemul_paynet_business
- Before live activation, confirm provider onboarding eligibility for the actual business and activity, no upfront or recurring costs, fees, verified ownership of an eligible USD Visa/Mastercard, and withdrawal currency with the issuer. Google login does not substitute for the financial provider's verification.
- Never display Sandbox funds as real funds. Do not use P2P transfers to bypass commercial onboarding.

## Local tests (no network or credentials)
`node --test commercial/paypal-sandbox-preflight.test.mjs`

## Optional Sandbox authentication check
Create Sandbox application credentials in https://developer.paypal.com/dashboard/applications/sandbox. Supply via a private server-side environment (never commit or paste them into chat or browser client):
- PAYPAL_MODE=sandbox
- PAYPAL_SANDBOX_CLIENT_ID
- PAYPAL_SANDBOX_CLIENT_SECRET

Run `node commercial/paypal-sandbox-preflight.mjs`. Only a redacted status is emitted. The HTTPS endpoint is hardcoded to Sandbox and redirects are rejected. No production endpoint or financial operations are implemented. A successful token response confirms only Sandbox API authentication. No real account or card verification has been performed by this check.

Authentication docs: https://developer.paypal.com/api/rest/authentication
