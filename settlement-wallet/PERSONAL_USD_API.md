# Personal USD API — CryptoS Wallet2027

Owner-only same-origin GET `/api/account/wallet/personal-usd` on the standalone service. Uses the existing verified Google/Neon session; no new public bearer key, no provider keys in browser, GitHub or logs.

Default: null amounts, disabled transfers, no totals or ledger writes. Kraken supports a server-side authenticated fiat balance observation with a dedicated **Query Funds only** key. The existing permission introspection must pass before requesting Balance. No crypto/stablecoin fallback. A successful response is an external observation, not account-ownership proof or spendable balance. Observations are shared between authenticated devices for 30 seconds in process memory; error responses do not reuse expired balances.

After the owner creates and verifies the dedicated key, configure ONLY the private standalone Render service with `PERSONAL_KRAKEN_USD_API_KEY`, `PERSONAL_KRAKEN_USD_API_SECRET`, then `PERSONAL_KRAKEN_USD_READONLY=true`. Do not enable on the commercial service. Use a dedicated key per running reader, no concurrent external reuse. Live testing, configuration, publication and provider credentials are not included in this PR.

Volet: currently awaiting verified balance-only credential scope and provider access. No Volet requests are made yet; never enable transfer-capable credentials. Both providers are separate, no summing and no implicit currency conversion.

References:
- https://docs.kraken.com/api/docs/rest-api/get-api-key-info
- https://docs.kraken.com/exchange/guides/rest/api-keys
- https://volet.com/docs/api/get-balances/

Offline tests: `node --test settlement-wallet/kraken-usd-readonly.test.mjs settlement-wallet/personal-usd-api.test.mjs`. Route access controls are tested in `server/neon-account.test.mjs`.

## Independent module

The protected endpoint includes `independent`: previous owner-signature status and owner-scoped historical Neon USD observations. No provider login is required for this data. Optional external adapters remain separate. Only the existing PayPal observation source is read; maib and other sources are excluded. Observations are never receipts, settlement or balance. `verifiedBalance:null` and `receiptVerification:not_configured` remain until a verified financial-evidence workflow exists. No new table, migration, or writes. The owner signature authenticates the owner, not a monetary claim. The wallet page identifies the own USD module and links the protected API.
