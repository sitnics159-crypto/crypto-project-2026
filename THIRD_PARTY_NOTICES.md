# Third-party dependency inventory — preliminary

This is an audit record, not a complete redistribution notice or a certification of compliance. Third-party authors retain their rights. Their original license texts and notices govern their code.

The machine-readable inventory is [docs/license-inventory.json](docs/license-inventory.json), generated from the committed package-lock.json (all non-root package entries, including optional and development packages). Declared metadata in the lockfile: 262 entries.

| Declared license | Entries |
| --- | ---: |
| (Apache-2.0 AND MIT) | 2 |
| 0BSD | 8 |
| Apache-2.0 | 23 |
| BSD-2-Clause | 1 |
| BSD-3-Clause | 1 |
| BlueOak-1.0.0 | 1 |
| ISC | 16 |
| MIT | 207 |
| MPL-2.0 | 1 |
| Unlicense | 2 |

Key dependencies: @neon/auth (Apache-2.0), pg (MIT), better-auth (MIT), playwright and playwright-core (Apache-2.0), esbuild (MIT), axe-core (MPL-2.0; development/test dependency). Review actual published packages, license texts, copyright notices and NOTICE files before distribution. Preserve required notices; for distributed MPL-covered files, review source availability and modifications under MPL-2.0. A test-only dependency should not be assumed to be shipped; verify actual bundles.

This inventory excludes non-npm material, API data terms, hosted services, browser binaries and externally loaded assets. Those require separate review. No upstream license text or attribution is replaced by this summary.

WalletConnect additions: lru-cache (BlueOak-1.0.0), multiformats (Apache-2.0 AND MIT), webidl-conversions (BSD-2-Clause). Retain applicable upstream license texts and copyright/NOTICE information when distributing bundles. Both licenses in the multiformats declaration apply. Blue Oak requires recipients to be given a copy of, or a link to, its license (https://blueoakcouncil.org/license/1.0.0). Metadata inventory alone is not legal clearance or a complete redistribution notice.

## OKX Connect Android prototype (PR #592)

The official packages `@okxconnect/universal-provider@1.9.1` and `@okxconnect/core@1.9.1` declare MIT. Their transitive `tweetnacl@1.0.3` and `tweetnacl-util@0.15.1` declare Unlicense; the LICENSE files in the installed npm packages were inspected and agree with the declared metadata (https://unlicense.org/). The checker accepts those two exact path/version/license tuples only; any other Unlicense dependency or a changed version requires review. The pre-existing optional `viem/node_modules/zod@3.25.76` lock entry is retained to allow clean installs with the CI npm version. SDK packages also include deprecated dependencies (core-js 2.6.12 and crypto-js 4.2.0); assess them before commercial release. The SDK core tarball does not include a standalone LICENSE file and universal-provider includes a bundled distribution notice. Verify actual upstream notices, SDK service terms and applicable redistribution obligations before commercial release. The inventory records metadata and is not owner/legal authorization or a license grant.

## MetaMask Bitcoin proof adapter

The pinned @metamask/bitcoin-wallet-standard 1.3.0 and @metamask/multichain-api-client 0.12.0 declare ISC; their installed upstream LICENSE files agree. Buffer 6.0.3 and base64-js 1.5.1 declare MIT; ieee754 1.2.1 declares BSD-3-Clause and its installed LICENSE was reviewed. The checker permits only the exact ieee754 path/version/license tuple, not a generic exception. Wallet Standard and Exodus Bitcoin Wallet Standard packages declare Apache-2.0. Retain applicable upstream license texts and notices in published distributions; this metadata review is not legal clearance.
