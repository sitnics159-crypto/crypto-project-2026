# Licensing plan — review draft, not a license grant

Date: 2026-12-06. Proposed policy only. This document does not grant rights, change existing rights, establish ownership, or approve commercial use of third-party data.

## Proposed open-core model

- Apache-2.0 (https://www.apache.org/licenses/LICENSE-2.0) is the candidate for a specifically approved, rights-cleared public core: read-only Sepolia transaction/address analysis, portable reports, documentation and reproducible tests. Commercial reuse and forks of licensed code would be permitted, including by competitors; grants may require a different acceptable license.
- Separately maintained commercial extensions (subscription and entitlement processing, premium analytics, business services) would retain their own terms. No blanket Apache license for the repository. Public visibility alone does not establish an open-source license. Existing third-party licenses continue to govern their own materials.
- Candidate file boundaries require a file-by-file inventory, including shared modules and embedded scripts. Do not assume index.html, mainnet code, commercial/, server/, account/, tests or bundled artifacts are entirely owned or entirely in scope. Do not publish proprietary secrets or rely on licensing to conceal public code.
- Keep branding and trademarks outside the proposed software grant; review third-party attribution and marks separately.

## Before adopting any license
- [ ] Verify authorship and authority to license each proposed file, including contributions, copied snippets, generated material and dependencies.
- [ ] Document human contributions and AI-assisted development; confirm grant-specific requirements and applicable rights. Runtime rule-based explanations are not evidence that development was human-only.
- [ ] Map every proposed open file and excluded file, including shared code, assets and build output; resolve mixed files before granting rights.
- [ ] Confirm grantor acceptance, license compatibility, actual third-party notices and distribution obligations.
- [ ] Obtain explicit owner approval of the exact file scope and official license text; then make a separate implementation PR with appropriate file-level notices.
- [ ] Review release packages, public documentation, data terms and commercial seller/payment eligibility before commercial release.

## Data and services
Code licenses do not grant rights to API data or hosted services. See docs/RELEASE_CHECKLIST.md for the existing, narrowly scoped Kraken and Blockscout correspondence. Verify updated terms and exact display/export/storage/redistribution uses (including Mainnet, raw market data and OHLC) before launch; do not assume a Sepolia permission covers Mainnet. Review Neon, Render, GitHub and other service agreements separately.

## Verification
Run `python3 scripts/check-licenses.py` and `python3 scripts/check-licenses.py --self-test`. The inventory is a snapshot of package-lock metadata, not legal clearance. New or changed dependencies require an updated inventory and human review. See THIRD_PARTY_NOTICES.md.
