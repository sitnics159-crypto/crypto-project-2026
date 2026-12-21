# Settlement Wallet — isolated scope

An independent, non-custodial settlement wallet module. This draft contains only unconfigured, read-only metadata and does not change the existing wallet, application routes, production deployment or database.

| Asset | Rail | Initial state |
| --- | --- | --- |
| USD | Fiat USD (not a stablecoin) | Provider and separate settlement account not configured |
| USDT | TON Mainnet token (network choice must be confirmed before activation) | New recipient and token identity not verified |
| ETH | Ethereum Mainnet native asset | New recipient not verified |

No native TON balance, BTC, CHF, USDC, TRON or other asset is in scope.

## Integration gates

1. Allocate a separate owner-authenticated service/namespace and separately configured recipient addresses. Do not reuse the existing wallet's credentials, addresses or financial ledger. Keys remain under owner control in a trusted external wallet; never collect private keys or recovery phrases. 
2. Verify the actual asset and network, ownership and recipient for ETH and USDT. Before any USDT receipt, require documented confirmation of the agreed chain and token contract identity. Use read-only integrations and separate receipt reconciliation with replay protection.
3. Reuse the design lessons of PRs #552, #554, #587 and #648 without importing production credentials or mutating the first wallet. Fiat USD requires an independently authorized merchant/payment or bank settlement account, with verification and a separate ledger. Sandbox evidence must never be counted as live receipts.
4. Only show a real balance or recipient after verification, otherwise display unavailable/not configured. Never infer zero balance from absence of evidence.
5. No actual transfers, real payment activation, production migrations, additional costs, or payment instructions until independently approved and verified. No confidential addresses or credentials belong in this repository.

Local deterministic tests: `node --test settlement-wallet/preview.test.mjs`. No external network, dependencies or funds required.
