# Personal USD API — CryptoS Wallet2027

Owner-only same-origin GET `/api/account/wallet/personal-usd` on the standalone service. Uses the existing verified Google/Neon session; no public bearer key, no provider keys in browser, GitHub or logs.

Default: independent USD only, null balance, disabled payments and transfers, empty external provider list, and no external API calls. Legacy Kraken, Volet, PayPal and Paynet integrations are not active in the standalone wallet. Historic observations are retained for audit only; no production records are erased. Card operations require a separately authorized real financial settlement channel; the own API is not a processor.

Offline tests: `node --test settlement-wallet/personal-usd-api.test.mjs settlement-wallet/paypal-personal.test.mjs`. Route access controls are tested in `server/neon-account.test.mjs`.

## Independent module

The protected endpoint includes `independent`: previous owner-signature status and owner-scoped historical Neon USD observations. No provider login is required for this data. Legacy adapters are retained in source but not connected to the standalone routing. Existing PayPal snapshots remain historical audit observations only; maib and other sources are excluded. Observations are never receipts, settlement or balance. `verifiedBalance:null` and `receiptVerification:awaiting_trusted_issuer` remain until a verified financial-evidence workflow exists. No new table, migration, or writes. The owner signature authenticates the owner, not a monetary claim. The wallet page identifies the own USD module and links the protected API.

## Receipt verification preparation

The offline verifier implements a proposed signed-attestation format, `cryptos-usd-receipt-v1`, with canonical fields, Ed25519, exact document SHA-256, USD cents, live settled credit, and owner/recipient binding through an independently enrolled issuer public key. No institution is represented as supporting this format; an authenticated financial issuer and documented signature process must first be identified. A PDF, image, hash, self-signed document or owner signature alone is not proof of settlement. Even a valid issuer signature requires durable reconciliation, duplicate/conflict handling, and independent evidence of final settlement before any balance accounting. The API only advertises readiness; no document upload or live issuer configured, no production migrations or writes. Test keys and documents are generated locally and fictional.

Windows PowerShell: calculate a local document checksum using `Get-FileHash -LiteralPath 'C:\path\receipt.pdf' -Algorithm SHA256`. This tests integrity only, not authenticity. Do not upload financial documents or disclose credentials in GitHub. PowerShell was unavailable to execute this command in the current Linux environment.

## Own machine API key (optional, read-only)

The standalone USD GET supports an optional private bearer credential scoped to `usd:read`, without external provider calls. Browser cookie authentication is unchanged. Configure only in the standalone Render service: `PERSONAL_USD_API_KEY_ENABLED=true`, `PERSONAL_USD_API_KEY_SHA256` (lowercase SHA-256 of a randomly generated lowercase 64-hex-character key, hashed as UTF-8 text), and `PERSONAL_USD_API_OWNER_SUBJECT` (exact authenticated Neon owner subject, verified against the existing owner session, never a client-supplied ID). All three settings are required. The saved owner proof is required on each keyed read. Rotate or revoke by replacing the digest or disabling the feature and redeploying. No database grant or migration is needed; no bearer key is stored server-side.

Use the local PowerShell environment variable `CRYPTOS_USD_API_KEY` only in the Authorization header to the exact HTTPS personal USD path, without query parameters. Example: `Invoke-RestMethod -Uri 'https://cryptos-wallet2027.onrender.com/api/account/wallet/personal-usd' -Headers @{Authorization = ('Bearer ' + $env:CRYPTOS_USD_API_KEY)}`. Never echo, share, commit or log the key. Without trusted financial settlement evidence the result remains `total:null`, regardless of access method; the key cannot issue USD or initiate payments or transfers.

## Hosted USD funding controls

The personal wallet's QR and Visa/Mastercard funding buttons send an owner-session-only POST to `/api/account/wallet/personal-usd/funding-session`. Only a UUID request ID is sent; the server fixes the initial amount at 1000 USD cents. Same-origin, verified owner Google session and a saved owner proof are required before a production adapter can prepare a checkout. The personal read-only bearer key cannot use this route.

`createUsdFundingCheckout` validates an explicitly installed production adapter's response: correct owner, USD amount, pending customer authorization, expiry and exact HTTPS checkout origin. Both buttons use the same checkout session; the existing QR encoder renders only that returned URL. The adapter must enforce idempotency, and must never charge a card directly. Card numbers, validity dates and CVV stay on the processor's hosted page. A checkout is not a receipt and cannot modify any ledger or balance.

No production adapter is installed, no provider URL or credentials are hardcoded, and no payment or payout execution is enabled. In the absence of a contracted provider the endpoint returns HTTP 503 `provider_not_authorized` and the UI does not show a QR or redirect. Installation requires an authorized provider-specific adapter and independently verified settlement reconciliation. Tests use fictional checkout sessions and no funds.
