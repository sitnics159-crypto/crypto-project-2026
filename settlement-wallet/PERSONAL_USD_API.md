# Personal USD API — CryptoS Wallet2027

Owner-only same-origin GET `/api/account/wallet/personal-usd` on the standalone service. Uses the existing verified Google/Neon session; no public bearer key, no provider keys in browser, GitHub or logs.

Default: null amounts, disabled transfers, no totals or ledger writes. Kraken supports a server-side authenticated fiat balance observation with a dedicated **Query Funds only** key. The existing permission introspection must pass before requesting Balance. No crypto/stablecoin fallback. A successful response is an external observation, not account-ownership proof or spendable balance. Observations are shared between authenticated devices for 30 seconds in process memory; error responses do not reuse expired balances.

After the owner creates and verifies the dedicated key, configure ONLY the private standalone Render service with `PERSONAL_KRAKEN_USD_API_KEY`, `PERSONAL_KRAKEN_USD_API_SECRET`, then `PERSONAL_KRAKEN_USD_READONLY=true`. Do not enable on the commercial service. Use a dedicated key per running reader, no concurrent external reuse. Live testing, configuration, publication and provider credentials are not included in this PR.

Volet: currently awaiting verified balance-only credential scope and provider access. No Volet requests are made yet; never enable transfer-capable credentials. Both providers are separate, no summing and no implicit currency conversion.

References:
- https://docs.kraken.com/api/docs/rest-api/get-api-key-info
- https://docs.kraken.com/exchange/guides/rest/api-keys
- https://volet.com/docs/api/get-balances/

Offline tests: `node --test settlement-wallet/kraken-usd-readonly.test.mjs settlement-wallet/personal-usd-api.test.mjs`. Route access controls are tested in `server/neon-account.test.mjs`.

## Independent module

The protected endpoint includes `independent`: previous owner-signature status and owner-scoped historical Neon USD observations. No provider login is required for this data. Optional external adapters remain separate. Only the existing PayPal observation source is read; maib and other sources are excluded. Observations are never receipts, settlement or balance. `verifiedBalance:null` and `receiptVerification:awaiting_trusted_issuer` remain until a verified financial-evidence workflow exists. No new table, migration, or writes. The owner signature authenticates the owner, not a monetary claim. The wallet page identifies the own USD module and links the protected API.

## Receipt verification preparation

The offline verifier implements a proposed signed-attestation format, `cryptos-usd-receipt-v1`, with canonical fields, Ed25519, exact document SHA-256, USD cents, live settled credit, and owner/recipient binding through an independently enrolled issuer public key. No institution is represented as supporting this format; an authenticated financial issuer and documented signature process must first be identified. A PDF, image, hash, self-signed document or owner signature alone is not proof of settlement. Even a valid issuer signature requires durable reconciliation, duplicate/conflict handling, and independent evidence of final settlement before any balance accounting. The API only advertises readiness; no document upload or live issuer configured, no production migrations or writes. Test keys and documents are generated locally and fictional.

Windows PowerShell: calculate a local document checksum using `Get-FileHash -LiteralPath 'C:\path\receipt.pdf' -Algorithm SHA256`. This tests integrity only, not authenticity. Do not upload financial documents or disclose credentials in GitHub. PowerShell was unavailable to execute this command in the current Linux environment.

## Own machine API key (optional, read-only)

The standalone USD GET supports an optional private bearer credential scoped to `usd:read`, without external provider calls. Browser cookie authentication is unchanged. Configure only in the standalone Render service: `PERSONAL_USD_API_KEY_ENABLED=true`, `PERSONAL_USD_API_KEY_SHA256` (lowercase SHA-256 of a randomly generated lowercase 64-hex-character key, hashed as UTF-8 text), and `PERSONAL_USD_API_OWNER_SUBJECT` (exact authenticated Neon owner subject, verified against the existing owner session, never a client-supplied ID). All three settings are required. The saved owner proof is required on each keyed read. Rotate or revoke by replacing the digest or disabling the feature and redeploying. No database grant or migration is needed; no bearer key is stored server-side.

Use the local PowerShell environment variable `CRYPTOS_USD_API_KEY` only in the Authorization header to the exact HTTPS personal USD path, without query parameters. Example: `Invoke-RestMethod -Uri 'https://cryptos-wallet2027.onrender.com/api/account/wallet/personal-usd' -Headers @{Authorization = ('Bearer ' + $env:CRYPTOS_USD_API_KEY)}`. Never echo, share, commit or log the key. Without trusted financial settlement evidence the result remains `total:null`, regardless of access method; the key cannot issue USD or initiate payments or transfers.
