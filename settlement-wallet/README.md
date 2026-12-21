# Crypto Projects 2027 — isolated personal wallet

Crypto Projects 2027 is the separate personal wallet interface hosted on the existing Crypto Project 2026 infrastructure. The original platform and wallet retain their names and scope.

An independent, owner-only personal wallet module with optional separately reconciled settlement records. Personal balances and commercial revenue are distinct. This draft contains unconfigured, read-only metadata and a non-crediting external receipt review model and does not change the existing wallet, application routes, production deployment or database.

| Asset | Rail | Initial state |
| --- | --- | --- |
| USD | Fiat USD (not a stablecoin) | Provider and separate settlement account not configured |
| USDT | TON Mainnet token (network choice must be confirmed before activation) | New recipient and token identity not verified |
| ETH | Ethereum Mainnet native asset | New recipient not verified |
| BTC | Bitcoin Mainnet native asset | New self-controlled recipient not verified |

No native TON balance, CHF, USDC, TRON or other asset is in scope.

## Integration gates

1. Allocate a separate owner-authenticated service/namespace and separately configured recipient addresses. Do not reuse the existing wallet's credentials, addresses or financial ledger. Keys remain under owner control in a trusted external wallet; never collect private keys or recovery phrases. 
2. Verify the actual asset and network, ownership and recipient for ETH, BTC and USDT. Before any USDT receipt, require documented confirmation of the agreed chain and token contract identity. Use read-only integrations and separate receipt reconciliation with replay protection.
3. Bitcoin: use a new owner-controlled Bitcoin Mainnet receive address, not an exchange deposit address. Bybit may be the external source of an independently authorized withdrawal. In addition, an existing Bybit deposit address may be listed in a separate owner-only external reference section, explicitly labeled exchange custody and excluded from settlement-wallet balance, confirmed revenue, and payment instructions. The same address may already appear in the original wallet; never create duplicate balance or receipt entries. Do not publish or store the actual address in the public repository. No Bybit API, authentication, balances or custody integration. Verify the address, network and owner control before publishing it, then reconcile confirmed on-chain receipts by transaction ID and output index. No actual withdrawal in this draft. The external reference is intentionally unconfigured until private configuration and address/account verification.
4. Reuse the design lessons of PRs #552, #554, #587, #636 and #648 without importing production credentials or mutating the first wallet. Personal fiat USD uses independently authorized personal provider or bank accounts; do not enable commercial acquiring for the personal wallet. Sandbox evidence must never be counted as live receipts.
5. Only show a real balance or recipient after verification, otherwise display unavailable/not configured. Never infer zero balance from absence of evidence.
6. No actual transfers, real payment activation, production migrations, additional costs, or payment instructions until independently approved and verified. No confidential addresses or credentials belong in this repository.

## Optional external fiat receipt reconciliation

PayPal Personal and maib are the primary external fiat review sources; Paynet is a fallback. None are connected accounts or wallet assets. Only USD and MDL are eligible as fiat receipt claims. The review-only model accepts the currency, amount in minor units and an opaque internal evidence UUID; no PAN, CVV, password, account ID, provider credential, screenshot or free text. The evidence UUID must later point to independently verified evidence held privately, not in this public repository. A review candidate is never a balance, deposit, confirmed payment or revenue. No automatic credit or conversion is available. Duplicate references are idempotent in the in-memory model, and conflicting amounts are rejected. Production persistence, authorization, durable uniqueness (including one provider receipt linked to one internal reference), verified bank/provider settlement evidence and separate commercial classification are mandatory before any accounting implementation. Personal transfers must not be automatically treated as sale revenue. Verify account and commercial eligibility/limits with each provider before allowing a payment; do not disguise commercial payments as personal ones.

## Private address candidate validation

The standalone server-side helper validates EIP-55 ETH addresses, TON Mainnet user-friendly checksums for the USDT recipient, and legacy P2PKH Bitcoin Mainnet addresses (other BTC formats are not supported by this draft). It rejects secret fields and unsupported chains, distinguishes exchange custody from self-controlled addresses, and compares canonical existing recipient identities when a private registry is supplied. A missing or unsupported registry comparison is unknown, never proof of independence. Source labels and a valid checksum are not owner or network proof. All candidates remain unverified, do not contribute to balances, and cannot enable payments. No actual user addresses or keys are committed. The authenticated owner-only interface, private configuration, durable storage, and asset-specific ownership and network checks remain pending.

Local deterministic tests: `node --test settlement-wallet/*.test.mjs`. No external network, dependencies or funds required.

## Personal external USD observations (P0)

A personal PayPal account cannot be treated as a live developer integration; PayPal requires Business for live API integration. See https://developer.paypal.com/api/rest. Use the owner's PayPal statement/account screen (https://www.paypal.com/reports/accountStatements) and maibank's balance/statement feature (https://www.maib.md/ru/persoane-fizice/maib-digital/maibank).

Optional server-only setting `PERSONAL_USD_SNAPSHOTS_JSON` accepts an array of at most two observations (one per provider). It must contain no card details, account identifiers, credentials or original statements. Each row is exactly: provider (paypal or maib), currency (USD), balanceMinor (nonnegative integer string in cents), observedAt (ISO UTC with milliseconds), source (account_screen or statement). Only configure after reviewing the source with the owner; keep statements in private control. Example with **fictional** values:
```json
[{"provider":"paypal","currency":"USD","balanceMinor":"1234","observedAt":"2026-01-01T00:00:00.000Z","source":"statement"}]
```
These are manually reported historical observations, never independently verified by the provider. Missing or malformed values display unavailable. Observations older than 24 hours are marked stale. No aggregate, no payment, no live connection, no database writes or commercial revenue. Only the existing owner-protected GET routes can return the observations. Never store real observations in GitHub. Updating the Render environment is a separate authorized step and may trigger a redeploy.

## Personal wallet proof preparation (P0)

`personal-address-proofs.mjs` is an isolated, ephemeral proof helper for ETH/Ethereum Mainnet and a TON Mainnet wallet intended for USDT. ETH uses a Crypto Projects 2027-specific EIP-191 message (https://eips.ethereum.org/EIPS/eip-191); TON uses a scoped random, expiring, one-use payload and the existing TON Proof signature primitive (https://docs.ton.org/applications/ton-connect/how-to/ton-proof). A TON wallet proof does not identify a USDT jetton, establish its balance, or authorize a transfer. Bitcoin remains reserve-only and no TRON or USDC activation is included.

A future **owner-authenticated** server route must pass the existing private registry from trusted server-side storage at issue and verification, never from a client. A duplicate or unknown comparison fails closed; do not use an empty registry unless its completeness has been established. The TON resolver must resolve the actual wallet's trusted public key independently (not a key sent by the client). The helper does not persist proof, configure a recipient, connect a wallet, or publish payment instructions. Independent route authorization, request throttling, durable separate registry design and review of proof verification are required before integration; production migrations require separate consent. Tests use generated/fixed fictional fixture keys only. No actual owner's keys or addresses belong in GitHub.

Tests: `node --test settlement-wallet/personal-address-proofs.test.mjs`. Fiat USD functionality and current PayPal/maib configuration are unchanged.
