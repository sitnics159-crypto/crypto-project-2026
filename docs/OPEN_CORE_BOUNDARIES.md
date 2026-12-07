# Open-core boundary inventory (review only)

This is a preliminary technical classification, not a license grant, a complete repository audit or proof of authorship. No files have been relicensed. No payment, authentication, deployment or production behavior is changed.

## Reviewed files
| File | Status | Reason |
| --- | --- | --- |
| `MVP_SPEC.md` | candidate | Public read-only specification; review authorship and external terms. |
| `token-balances.mjs` | candidate | Public Sepolia normalization, fetch and DOM integration; data rights remain separate. |
| `i18n.mjs` | shared-review | Contains Sepolia, market data and user-facing terms; review all strings before licensing. |
| `insight-report.mjs` | shared-review | Used by Sepolia and Mainnet reporting; split any premium-specific features before approval. |
| `index.html` | shared-review | Inline code, UI, market data and report features; cannot approve whole file by assumption. |
| `mainnet.html` | excluded | Mainnet interface outside initial Sepolia grant scope. |
| `mainnet.mjs` | excluded | Mainnet adapter outside initial Sepolia grant scope. |
| `legal.html` | excluded | Legal and service terms are not software license grants. |
| `account/client.mjs` | excluded | Account and authentication integration. |
| `server/sepolia-http.mjs` | shared-review | Imports both analytics and account/commercial persistence modules; separate runtime entrypoints only after tests. |
| `server/commercial-db-subscriptions.mjs` | excluded | Subscription and schema installation. |
| `server/commercial-db-receipts.mjs` | excluded | Payment receipt and canonical credit persistence. |

All other files are unreviewed and excluded from any proposed license scope by default. In particular, commercial/, account/, server/, databases/migrations, build outputs and third-party material must not be inferred to be open from repository visibility.

## Next work
1. Review candidate authorship, AI provenance, upstream snippets and required notices.
2. Inventory all tracked files and map shared code; isolate analytics modules from payment/account adapters in a separate tested refactor. Do not expose secret configuration.
3. Review API data rights separately for each network and export format.
4. Obtain explicit owner approval for an exact file list and license text, then implement that scope in a separate PR. Keep commercial extensions separate. Grant acceptance remains unconfirmed.
5. Before commercial launch, validate purchase, refund, duplicate-event prevention, recovery and authorized seller/payment eligibility. No real payments are authorized by this document.

Run `python3 scripts/check-open-core-boundaries.py`. It checks the manifest structure, reviewed paths, candidate content against recorded Git blob hashes and the absence of an accidental root license while this proposal remains inactive. Changes to candidate code require refreshed review; unlisted files remain excluded. It does not prove code provenance, runtime isolation, license compatibility, or legal ownership.
