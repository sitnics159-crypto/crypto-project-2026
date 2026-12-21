# CryptoS Wallet2027 — isolated personal wallet

CryptoS Wallet2027 is the separate personal wallet interface hosted on the existing Crypto Project 2026 infrastructure. The original platform and wallet retain their names and scope.

An independent, owner-only personal wallet module with optional separately reconciled settlement records. Personal balances and commercial revenue are distinct. The personal interface and its owner-only proof routes are separate from the original wallet and its database records; public indexed balances and fiat snapshots are never credited to either ledger.

| Asset | Rail | Initial state |
| --- | --- | --- |
| USD | Fiat USD (not a stablecoin) | Provider and separate settlement account not configured |
| TON | TON Mainnet native asset (Tonkeeper) | New owner address; read-only after proof |
| USDT | TON Mainnet token | Same TON owner address; read-only after proof |
| ETH | Ethereum Mainnet native asset (Trust Wallet) | Separate owner address; read-only after proof |
| BTC | Bitcoin Mainnet native asset | New self-controlled recipient not verified |

Native Ethereum Mainnet is supported separately from TON in both wallets; CHF, USDC, wrapped ETH on TON and TRON are not in scope for the personal wallet. Bitcoin remains reserve-only.

## Integration gates

1. Allocate a separate owner-authenticated service/namespace and separately configured recipient addresses. Do not reuse the existing wallet's credentials, addresses or financial ledger. Keys remain under owner control in a trusted external wallet; never collect private keys or recovery phrases. 
2. Verify independent ETH and TON address ownership and independently verify token identity; BTC remains reserve-only. Before any USDT receipt, require documented confirmation of the agreed chain and token contract identity. Use read-only integrations and separate receipt reconciliation with replay protection.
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

## Shared TON foundation (P0)

The owner uses a single distinct Tonkeeper TON Mainnet address for the personal wallet. The existing server-side TON Proof verifier and trusted public-key resolver from Crypto Project 2026 are reused; the ephemeral challenge namespace and recipient remain separate. Both issuance and verification compare the selected address with the original registry, including canonical cross-token TON ownership. A separate native ETH/Ethereum Mainnet challenge uses the existing EIP-191 verifier and the distinct personal-wallet message; direct token-specific TON ownership challenges are rejected.

After a successful proof the server reads TON and USDT through publicly indexed TON Center data, reusing the existing USDT master and atomic number formatter. Both returned results are explicitly outside ledger totals; missing or inconsistent data remains unavailable. ETH Mainnet is separately read through Blockscout after its own successful ownership proof; no wrapped ETH card, bridge or wrapped-token balance is enabled. A native ETH address is not a TON recipient.

The new proof remains ephemeral, requires the authenticated owner and either a compatible injected Tonkeeper bridge or Ethereum provider (Trust Wallet), does not persist recipients, and cannot move funds. A previously uninitialized TON wallet may not expose a trusted public key and therefore may not verify; do not fund it merely for a test. No production migrations or payment activation are included. PayPal Personal and maib remain external fiat sources, with USD off-chain. No seed phrase, private key, or actual user address is committed.
