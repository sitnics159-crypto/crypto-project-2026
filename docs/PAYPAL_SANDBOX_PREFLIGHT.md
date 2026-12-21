# Crypto Projects 2027 — PayPal Sandbox preflight (P0)

Scope: isolated authentication diagnostic only. Not a wallet balance, payment acceptance, withdrawal, or evidence of production eligibility. No existing wallet/auth routes, Render settings, Neon schema, Stripe config, or blockchain integrations are changed.

- PayPal documents sending, receiving and withdrawal for Moldova: https://developer.paypal.com/payouts/supported-features
- Payouts recipients are PayPal account identifiers, not arbitrary debit cards: https://developer.paypal.com/payouts/overview/
- Paynet Business advertises an MDL account; USD settlement without FX is not established: https://paynet.md/en/news/details/ecosistemul_paynet_business
- Before live activation, confirm provider onboarding eligibility for the actual business and activity, no upfront or recurring costs, fees, verified ownership of an eligible USD Visa/Mastercard, and withdrawal currency with the issuer. Google login does not substitute for the financial provider's verification.
- Never display Sandbox funds as real funds. Do not use P2P transfers to bypass commercial onboarding.

## Owner's personal fiat USD route — P0 (2026-12-21)

The owner specified a personal, non-commercial wallet. Do not onboard as a merchant just to enable personal withdrawals. Keep commercial receipts and Sandbox evidence separate from personal funds.

**Preferred route for validation:** owner's PayPal Personal account → eligible owner-owned maib USD Visa/Mastercard → confirmed USD credit in maibank. This is a provider-hosted manual withdrawal flow, not a payout API integration. Our Google/Neon session remains for the app only, not bank authorization. BTC is a reserve route; existing ETH/TON and paused crypto integrations remain unchanged.

Official references:
- PayPal Moldova card eligibility: https://www.paypal.com/md/cshelp/article/can-i-transfer-money-to-my-debit-card-help497
- PayPal Moldova personal fees: https://www.paypal.com/md/digital-wallet/paypal-consumer-fees
- maib Red card (USD option and bank-side PayPal top-up terms): https://www.maib.md/en/persoane-fizice/carduri-de-debit/cardul-red-de-la-maib
- maib Google Wallet (payment use, not a withdrawal API): https://www.maib.md/en/persoane-fizice/servicii-digitale/google-pay
- Developer API eligibility: https://developer.paypal.com/api/rest — business account required for live integrations and testing outside the US.

Validation gates (no money movement):
1. Owner signs into PayPal Personal on PayPal's own site, opens Wallet and verifies whether the existing maib card is linked and eligible for withdrawal. No card number, security code, password, access token or personal transaction screenshot in GitHub.
2. Verify with maibank that the underlying card account is denominated in USD. Check the actual card product's fees and terms; Red product terms do not establish eligibility for every maib card.
3. In PayPal's withdrawal preview, if available without submission, check source currency USD, destination currency USD, exchange/conversion details, and exact fee. Do not confirm a transfer. No requirement to top up to obtain a preview; if no balance, leave verification pending.
4. No forced FX, no advance funding, and no new recurring costs. A per-withdrawal charge is possible and is not an advance fee. Ensure actual use is permitted under provider terms; personal account must not be used to evade required commercial onboarding.
5. A real USD credit is evidenced only by matching provider withdrawal and bank credit, with owner approval of the transfer in a later, separate step. Never label an estimate, sandbox receipt, or unsupported external balance as settled fiat.

**Current status:** personal account login, card eligibility and USD settlement not verified; no live integration or transfer enabled. The Sandbox probe below is optional technical preparation only, not a prerequisite for manual personal withdrawals and not a substitute for the above gates.

## Local tests (no network or credentials)
`node --test commercial/paypal-sandbox-preflight.test.mjs`

## Optional Sandbox authentication check
Create Sandbox application credentials in https://developer.paypal.com/dashboard/applications/sandbox. Supply via a private server-side environment (never commit or paste them into chat or browser client):
- PAYPAL_MODE=sandbox
- PAYPAL_SANDBOX_CLIENT_ID
- PAYPAL_SANDBOX_CLIENT_SECRET

Run `node commercial/paypal-sandbox-preflight.mjs`. Only a redacted status is emitted. The HTTPS endpoint is hardcoded to Sandbox and redirects are rejected. No production endpoint or financial operations are implemented. A successful token response confirms only Sandbox API authentication. No real account or card verification has been performed by this check.

Authentication docs: https://developer.paypal.com/api/rest/authentication
