# Third-party dependency inventory — preliminary

This is an audit record, not a complete redistribution notice or a certification of compliance. Third-party authors retain their rights. Their original license texts and notices govern their code.

The machine-readable inventory is [docs/license-inventory.json](docs/license-inventory.json), generated from the committed package-lock.json (all non-root package entries, including optional and development packages). Declared metadata at review: 71 entries.

| Declared license | Entries |
| --- | ---: |
| 0BSD | 1 |
| Apache-2.0 | 3 |
| ISC | 2 |
| MIT | 64 |
| MPL-2.0 | 1 |

Key dependencies: @neon/auth (Apache-2.0), pg (MIT), better-auth (MIT), playwright and playwright-core (Apache-2.0), esbuild (MIT), axe-core (MPL-2.0; development/test dependency). Review actual published packages, license texts, copyright notices and NOTICE files before distribution. Preserve required notices; for distributed MPL-covered files, review source availability and modifications under MPL-2.0. A test-only dependency should not be assumed to be shipped; verify actual bundles.

This inventory excludes non-npm material, API data terms, hosted services, browser binaries and externally loaded assets. Those require separate review. No upstream license text or attribution is replaced by this summary.
