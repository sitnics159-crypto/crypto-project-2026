# Development Checkpoint

## Current checkpoint — 2026-12-05 Europe/Chisinau

- The public home page and [site policies](https://sitnics159-crypto.github.io/crypto-project-2026/legal.html) returned HTTP 200. The home page links to the policies. The [GitHub Pages deployment after PR #323](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47503411483) succeeded.
- On the live [account page](https://crypto-project-2026.onrender.com/account), an existing user signed in and the page showed Free. Signing out restored the sign-in form. A subsequent direct browser request to the subscription API in the same tab returned `sign_in_required`. A separate unauthenticated HTTP probe returned HTTP 401 with `Cache-Control: no-store`.
- [PR #322](https://github.com/sitnics159-crypto/crypto-project-2026/pull/322) merged the Stripe test checkout adapter. Real payments remain disabled. Paddle acknowledged receipt of the seller eligibility inquiry for Moldova. Approval is pending.
- Browser verification of the public Sepolia page passed for a known transaction and address. The address history expanded from 5 to 10 entries. The ERC-20 section reported an upstream rate limit and CSV stayed disabled. ERC-20 pagination and CSV export remain pending.

## Stripe test checkout checkpoint — 2026-12-05 10:23 Europe/Chisinau

- Base `main`: [`008399fa85a4217f8f88d5f3f9ea200f7843834c`](https://github.com/sitnics159-crypto/crypto-project-2026/commit/008399fa85a4217f8f88d5f3f9ea200f7843834c). Work is on `commercial/payment-prep-2026-12-05` in a separate worktree; the existing Neon Auth worktree and its uncommitted changes were left untouched.
- Yesterday's financial and account verification reached [PR #316](https://github.com/sitnics159-crypto/crypto-project-2026/pull/316); these completed checks are not the next task. Merged [PR #269](https://github.com/sitnics159-crypto/crypto-project-2026/pull/269) covered atomic activation and recovery ([checkout integration CI](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47288369111)). [PRs #290](https://github.com/sitnics159-crypto/crypto-project-2026/pull/290), [#292](https://github.com/sitnics159-crypto/crypto-project-2026/pull/292), [#294](https://github.com/sitnics159-crypto/crypto-project-2026/pull/294), and [#295](https://github.com/sitnics159-crypto/crypto-project-2026/pull/295) verified reservation-bound replay, PostgreSQL crash recovery, lost-ack idempotency, and financial reconciliation. [PRs #305–#310](https://github.com/sitnics159-crypto/crypto-project-2026/pulls?q=is%3Apr+is%3Amerged+305..310) passed sandbox CI for migration preservation, backup/restore, signed manifests, stale-checkpoint rejection, and denial after independent restore; final [commercial CI](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47333881081) and [recovery drill](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47333881086) both succeeded on PR #310. PRs [#311](https://github.com/sitnics159-crypto/crypto-project-2026/pull/311)–[#316](https://github.com/sitnics159-crypto/crypto-project-2026/pull/316) then passed their relevant checks, including sandbox schema opt-in ([#312 checks](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47335535717)), account/subscription ownership ([#313 checks](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47351291636)), password recovery ([#315 checks](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47357296219)), and cancellation/expiry fallback ([#316 checks](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47362777531)). These tests used isolated CI/Neon test data; they are not production payment or provider settlement tests.
- Added `commercial/stripe-test-checkout.mjs` and `commercial/stripe-test-checkout.test.mjs`; updated `commercial/RELEASE_READINESS.md` with the exact implementation boundary and remaining steps.
- Local verification: `node --test commercial/*.test.mjs` — 84 passed, 1 skipped, 0 failed. No real provider credentials, external checkout, production database, or payment activation were used.
- Scope: opt-in Stripe test-mode Checkout Session creation and webhook signature/order verification. There is still no production payment adapter or subscription fulfillment from Stripe events. Live payments remain disabled.
- Next action: integrate verified Stripe events with the durable payment/activation ledger and add focused recurring invoice/refund coverage in test mode. Reuse the already-passed verification through PR #316; run affected checks and required CI only.

## Earlier checkpoint — 2026-12-05 10:09 Europe/Chisinau

- Verified `main` SHA: [`008399fa85a4217f8f88d5f3f9ea200f7843834c`](https://github.com/sitnics159-crypto/crypto-project-2026/commit/008399fa85a4217f8f88d5f3f9ea200f7843834c). Checks report success on this SHA: [Validate](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298112), [deterministic offline tests](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298176), [live API smoke](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298888), [Pages deployment](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298783), [commercial module tests](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298487), [mainnet read-only tests](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298478), [secret-history audit](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47374298535), and [scheduled public HTTP security audit](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/47484072199).
- Render reports the `crypto-project-2026` service live on this commit. Direct page/health endpoint checks were unavailable in this session, so a live browser verification remains open.
- Public launch scope remains the read-only Ethereum explorer and reference data. **Real payment acceptance remains disabled.** No production payment activation or production database migration was performed.
- On an isolated Neon sandbox, migrations 028–029 were applied and verified: canonical payment ID is present, unique per provider, and required for new writes; the reconciliation view grants SELECT to the auditor role. A rollback-contained SQL check confirmed duplicate and missing IDs are rejected; all test rows were rolled back. Production remains unchanged.
- Commercial release gate remains **NO GO for real payments**. Provider approval, settlement/refund verification, legal and operational readiness, and recovery evidence remain outstanding.
- Manual release checks remain open: verify the published Pages build at the exact candidate SHA, exercise transaction/address lookup and ERC-20 pagination/export, and record the release decision.
- **Next action:** complete the browser-based release verification for the public read-only MVP while keeping real payment acceptance disabled.

### Session record — 2026-12-05

- Branch: `docs/launch-checkpoint-2026-12-05`; checkpoint commit: [`e26d3a6506bd7826ce391cdd31fda821e77183a5`](https://github.com/sitnics159-crypto/crypto-project-2026/commit/e26d3a6506bd7826ce391cdd31fda821e77183a5).
- Scope: record the verified launch posture and sandbox-only payment-schema rehearsal. No app code, production database, payment provider, or production configuration changed.
- Tests run in this session: one rollback-contained SQL behavior check on the Neon sandbox; no application test suite was run. GitHub Actions status links above are observations of existing runs, not tests run in this session.
- Open blocker: direct browser verification of the published site and release checklist sign-off.


## Verified checkpoint — 2026-11-26

- Published baseline: [`ed0613b195e0efbc88fb0f994f747527c85aa720`](https://github.com/sitnics159-crypto/crypto-project-2026/commit/ed0613b195e0efbc88fb0f994f747527c85aa720). [Validate static site](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45779285428), [Live API integration smoke test](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45779285514), [Deploy static content to Pages](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45779285503), [Deterministic offline tests](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45779285435) succeeded on this commit.
- [PR #89](https://github.com/sitnics159-crypto/crypto-project-2026/pull/89) published the lookup data notice and referrer policy. The live site displayed the notice and opened a known Sepolia transaction and address. [PR #91](https://github.com/sitnics159-crypto/crypto-project-2026/pull/91) made CSV export unavailable while a changed transfer filter loads. The offline suite exercises the transition, and the live API check verifies export.
- [PR #87](https://github.com/sitnics159-crypto/crypto-project-2026/pull/87) recorded the launch criteria, and [PR #90](https://github.com/sitnics159-crypto/crypto-project-2026/pull/90) updated the public README. Use the [release checklist](RELEASE_CHECKLIST.md) to assess the selected release candidate.
- [Draft PR #88](https://github.com/sitnics159-crypto/crypto-project-2026/pull/88) contains the preview without Kraken at `2a91d1d413ed75d420e8ebc6c7415fcaa5733d69`. Its [Chromium run](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45779886791/job/139772494337) verified Sepolia lookup, the lookup notice, a CSV with 50 outgoing ERC-20 transfers, and requests limited to the local preview and Blockscout.
- The December 25 target is subject to the selected release scope, provider permissions, and release-day verification. The reserve preview still depends on Blockscout Sepolia.

## Current checkpoint — 2026-11-25

Verified base on `main`: [`06902b789b026a7c80b3b0115c325c90808d4fa2`](https://github.com/sitnics159-crypto/crypto-project-2026/commit/06902b789b026a7c80b3b0115c325c90808d4fa2). The historical snapshots below are retained for context.

- [PR #69](https://github.com/sitnics159-crypto/crypto-project-2026/pull/69) merged at the previous baseline and added a hash-based meta CSP. [PR #68](https://github.com/sitnics159-crypto/crypto-project-2026/pull/68) added the npm lockfile. Both browser workflows use `npm ci --ignore-scripts` and install Chromium separately.
- [PR #60](https://github.com/sitnics159-crypto/crypto-project-2026/pull/60) and [PR #67](https://github.com/sitnics159-crypto/crypto-project-2026/pull/67) are open documentation-only checkpoint proposals. Both diverged from the pre-#73 baseline and have older checkpoint contents. Use this checkpoint for the current release baseline. Issue #35 was completed by PR #38 as recorded in the prior checkpoint work.
- [Protect main](https://github.com/sitnics159-crypto/crypto-project-2026/rules/27884964) is active for `refs/heads/main`. It requires a PR, squash merge, and strict `validate` and `browser-smoke` status checks. The bypass list is empty.

### Current main CI and deployment

- [Validate static site](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45635614479) — success on push.
- [Deterministic offline tests](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45635614536) — success on push.
- [Live API integration smoke test](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45635614520) — success on push.
- [Deploy static content to Pages](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45635614436) — success on push.

### Published-site audit

- [GitHub Pages](https://sitnics159-crypto.github.io/crypto-project-2026/) returned HTTP 200 over HTTPS. The downloaded body matched the Git blob for `index.html` at the pre-#73 SHA (`0284d5bf851aab17b056a58f3ac9766bcf5f0b1a`, blob `275607153ff527724b407ed6cd2dacfb8825d089`).
- The published HTML contains one inline script. Its recomputed SHA-256 matched the meta CSP value. The policy defaults to denying resources and limits API connections to Blockscout Sepolia and Kraken.
- The observed response included `Strict-Transport-Security: max-age=31556952`. It did not include HTTP `Content-Security-Policy`, `X-Frame-Options`, or `X-Content-Type-Options` headers. The meta policy provides script and resource restrictions. Framing protection would require a response-header control.
- [PR #74](https://github.com/sitnics159-crypto/crypto-project-2026/pull/74) added checks for both rendered USD quotes when the market panel reports success. Scheduled runs fail if quotes are unavailable. PR and push runs emit a warning in that case. The strict scheduled path has yet to run.
- The [browser-smoke log after PR #74](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45622009279/job/139232332218) confirmed both Kraken quotes, five initial ERC-20 rows, token-decimal fallback to 18, local expansion to ten rows, and CSV download. The live workflow exercised local expansion; the separate published-site pass below exercised a second API page.

- On the published site, both Kraken USD quotes and hourly histories loaded. Public Sepolia address and transaction lookups succeeded. The ERC-20 list loaded 100 transfers after requesting a second page, and the CSV contained 100 unique transaction-hash/log-index pairs involving the test address.
- Narrow and wide layout checks found no horizontal overflow. Targeted keyboard checks covered form order, address submission, transaction links, pagination, ERC-20 filters, and CSV export with visible focus outlines.
- [PR #73](https://github.com/sitnics159-crypto/crypto-project-2026/pull/73) improved the two primary submit buttons. The published page was checked after deployment and both buttons used the new gradient. Calculated white-text contrast at the gradient stops is 5.24:1 and 6.84:1.

- [PR #77](https://github.com/sitnics159-crypto/crypto-project-2026/pull/77) restricted the Pages payload to `index.html`. The deployment log listed that as the sole file. After deployment, the site displayed both Kraken quotes and the public Sepolia test address balance. The three sampled former file URLs (npm manifest, offline test, and checkpoint) displayed the Pages 404 page.

- [PR #76](https://github.com/sitnics159-crypto/crypto-project-2026/pull/76) added regression assertions that repeating the lookup restores both activity lists after either simulated Blockscout activity failure. Both cases passed on main.
- [PR #78](https://github.com/sitnics159-crypto/crypto-project-2026/pull/78) added a persistent address lookup status. On the published site, a successful lookup populated the status with «Обзор адреса готов.» and keyboard focus remained in the address field. The browser regression verifies reset and completion, including partial activity failure and retry.

### Release rehearsal

- Used the [release checklist](RELEASE_CHECKLIST.md) on the candidate at `06902b789b026a7c80b3b0115c325c90808d4fa2`. The Pages upload log listed `index.html` as the sole file, and the browser smoke log confirmed both Kraken quotes.
- Opened saved Sepolia transaction and address URLs directly and reloaded both results. Invalid input showed format guidance and kept focus in its field. An unknown transaction produced a clear not-found message, and a known hash worked on retry. For the sampled address without history, Blockscout returned an overview with an unknown balance and zero activity. The live address-not-found branch was not exercised.
- Exported both ERC-20 directions for the public Sepolia test address. The outgoing CSV contained all 50 loaded transfers while five were displayed. The incoming CSV contained both loaded transfers. The event IDs were unique and all rows matched the selected direction and ERC-20 type.

### Remaining release verification

1. Address overview speech check completed on 2026-11-25. The project owner reported hearing «Обзор адреса готов» from Windows Narrator after submitting the public Sepolia test address with Enter on the published site. This was a targeted manual check of the completion announcement.
2. Verify the first strict scheduled market smoke result and keep conditional ERC-20 coverage visible in the workflow logs. The offline suite already exercises timeout, rate-limit, server-error, partial-market, and retry cases.
3. Keep GitHub Pages for the current static, read-only MVP. The latest observed HTTP response did not include framing or MIME-sniffing protections. Revisit hosting if response-header controls become a release requirement or the product adds sensitive or state-changing interactions. The previous header sample is recorded above; headers have yet to be reverified on the current deployment.
4. Keep the MVP static and read-only. The planned commercial launch date of 2026-12-25 remains a target pending release verification.

### GitHub Pages rollback

1. Identify the change responsible for the regression and verify the last known-good Pages deployment. For a regression introduced by [PR #78](https://github.com/sitnics159-crypto/crypto-project-2026/pull/78), the verified pre-change baseline is `5d338fe65bce583b05a01720c54c58a83b5865b0` ([successful deploy](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45627749375)).
2. Create a branch from current `main` and revert the responsible squash commit. Review the diff for unrelated changes. If the revert conflicts with later changes, resolve it on the branch and verify the intended application or deployment behavior.
3. Open a rollback PR. Wait for `validate`, `browser-smoke`, and `offline-tests` on the current PR head and obtain explicit approval for the squash merge under Protect main.
4. After merge, verify CI and Pages deployment on the exact new `main` SHA. Check that the artifact matches the `Stage site files` step for the rollback target. Versions with ERC-20 balances require both `index.html` and `token-balances.mjs` from the same commit so the module integrity hash matches. On the published site, confirm a known Sepolia transaction and address. If the restored version includes ERC-20 balances, load them from the address overview. If it includes market quotes, verify both USD quotes. Record the rollback PR, the post-merge SHA, the deployment run, and any degraded behavior.

---

> Historical checkpoint originally verified 2026-11-24. The section after PR #62 is a later historical snapshot.

## Repository

- Repository: `sitnics159-crypto/crypto-project-2026`
- Default branch: `main`
- Current main SHA: `82a5bf3093f4fc555e20e1547730653bd09f45ee`
- Product: static prototype for public Ethereum Sepolia transaction/address lookup and public BTC/ETH market reference data.
- GitHub Pages: https://sitnics159-crypto.github.io/crypto-project-2026/

## Product and safety boundaries

- Keep the MVP static and read-only: public Sepolia data and public market reference data.
- Do not add wallet connections, private-key or seed-phrase handling, transaction signing, or transaction submission.
- Risk labels are evidence-based warnings, not proof of fraud or safety.
- Changes should improve reliability, security, or commercial value.

## Verified merged pull requests

| PR | Change | Merge commit |
|---|---|---|
| #24 | ERC-20 event-decimals fallback | `83079dfc1c844e34e30e300e22c164e7362053ec` |
| #25 | Continuous evolution principle | `37a60c0bf255202cb09e46076ea9fda48db0cf11` |
| #26 | Interruption-safe continuous development system | `c115264710b57a9ef24da7fe23e889a5e03eee69` |
| #27 | Earlier development checkpoint refresh | `d54a7e6d2311c4b6ee7b7cdace492489a6a0abfe` |
| #28 | Weekly CI health checks | `e642c924d2d4c6db57f0b0a93598383b26f02995` |
| #30 | Token metadata retries, CSV formula-injection safeguards, immutable Actions pins, Playwright pin | `c158099304812bd96874771d2d82bcf364727915` |
| #32 | Stale address lookup and pagination response guards | `7b860772d4acedb360c50b3925c38ef08f4a8f33` |
| #36 | Responsible security reporting policy (`SECURITY.md`) | `82a5bf3093f4fc555e20e1547730653bd09f45ee` |

## Current pull requests and issues

- PR #29 — earlier checkpoint refresh — CLOSED as stale and diverged from current `main`; superseded by replacement PR #37.
- PR #33 — old security-policy branch — CLOSED; superseded by merged PR #36.
- PR #36 — security policy — MERGED.
- Issue #31 — stale address/pagination response race — CLOSED as completed by PR #32.
- Issue #35 — separate deterministic offline tests from live API smoke tests — OPEN and remains the next engineering task.

## CI and GitHub Pages on current main

All results below are for main SHA `82a5bf3093f4fc555e20e1547730653bd09f45ee`:

- Validate static site: SUCCESS — [run 45346728309](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45346728309).
- Browser smoke test: SUCCESS — [run 45346728411](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45346728411).
- GitHub Pages deployment: SUCCESS on attempt 2 — [run 45346728428](https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45346728428). Attempt 1 uploaded the Pages artifact but the deploy action temporarily reported that artifact metadata was unavailable; retry succeeded.
- Workflow success confirms deployment action completion; it is not a substitute for a separate visual browser review of the published site.

## Repository protection

The repository ruleset was independently read from GitHub on 2026-11-24:

- Ruleset: `Protect main`, ID `27884964`, enforcement `active`.
- Target: `refs/heads/main`; bypass list empty; current user bypass: `never`.
- Pull requests required; squash is the only allowed merge method.
- Deletion and non-fast-forward updates are restricted.
- Required status checks: `validate` and `browser-smoke`, with strict status-check policy enabled.
- Required approving review count is 0; this ruleset requires a PR and checks but does not require a human approval review.

## Security and reliability notes

- `SECURITY.md` documents private-first vulnerability reporting, a safe fallback if private reporting is unavailable, and the static prototype's no-wallet/no-secret boundaries.
- Token metadata lookup has a 10-second timeout, deduplicates concurrent requests, caches definitive results, and permits retries after transient failures.
- CSV export protects formula-like values, including leading whitespace/newlines and full-width formula operators.
- Address lookup and transaction/ERC-20 pagination use request generations and abort guards so stale responses and stale `finally` handlers cannot overwrite newer UI state.
- CI dependencies are pinned to immutable GitHub Actions commit SHAs; Playwright is pinned to `1.65.1`.
- No Content-Security-Policy meta element is present. GitHub Pages does not provide repository-level arbitrary response-header configuration; a meta CSP is not equivalent to an HTTP response header. Revisit hosting only if stronger response-header controls become a release requirement.
- No wallet connection, private-key, seed-phrase, or transaction signing/sending flow is part of the MVP.

## Next work queue

1. Issue #35: separate deterministic, network-free application tests from live Blockscout/Kraken integration smoke checks. Add fixtures for transaction parsing, token decimals, CSV safety, pagination/filtering, stale requests, and timeout/429/5xx handling.
2. Keep deterministic tests independent of upstream availability; report offline and live integration layers separately in CI.
3. Continue final repository and deployment audit after the test split.
4. Select an appropriate project license before adding a `LICENSE`; do not assume one.

## Session protocol

- Start by reading this checkpoint and `.github/CONTINUOUS_DEVELOPMENT_SYSTEM.md`, then refresh GitHub state.
- Use focused branches, inspect relevant code/tests, make minimal changes, run checks, and review the final diff and secrets.
- Update this checkpoint with the exact date, branch/PR, SHAs, test results, risks, and next action.
- GitHub is the durable source of truth; chat history is not a substitute.
- Do not merge a PR without explicit user approval for that specific PR.

## Next action

Implement Issue #35 as a focused test-infrastructure change, preserving the static MVP and no-wallet/no-secret boundaries.


---

## Authoritative state refresh — 2026-11-24, after PR #62

This section supersedes earlier snapshot statements in this document wherever they conflict. GitHub live state was refreshed after PR #62 merged.

### Current repository state

- Current `main` SHA: `66515185728186c80ad4227faf02066967a0ebf2`.
- Latest main commit: `Test inert rendering of untrusted Blockscout data (#62)`.
- Published site: https://sitnics159-crypto.github.io/crypto-project-2026/
- Only open pull request found: PR #60, `Refresh development checkpoint after PR #59`. It is based on an older main SHA (`0673cef328cc378c8189a7a8cc6d1306ea8dc5aa`) and its content is now stale after PRs #61 and #62. Leave it open and unmodified until its disposition is explicitly decided; this refreshed checkpoint is prepared from current main.
- PR #61, `Report details for incomplete axe accessibility checks`, is MERGED (merge commit `2a44e1658a43b89c9c3544b61db923e6766568f4`).
- PR #62, `Test inert rendering of untrusted Blockscout data`, is MERGED (merge commit `66515185728186c80ad4227faf02066967a0ebf2`).
- Issue #35, `Separate deterministic application tests from live API smoke tests`, is CLOSED as completed. The separation and its regression coverage are already present on main; do not reopen or repeat this work.

### Main CI and deployment verification

All four push checks completed successfully on the exact current main SHA `66515185728186c80ad4227faf02066967a0ebf2`:

- Validate static site — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45417808385
- Deterministic offline tests — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45417808414
- Live API integration smoke test — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45417808594
- GitHub Pages deployment — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45417808675

These results confirm the corresponding CI jobs and deployment action succeeded. They do not constitute a separate manual visual review of the published site or a full security/penetration test.

### Accessibility and untrusted API data

- PR #61 added detailed diagnostics for axe incomplete results and expanded accessibility checks for transaction/address error states and loading/result/pagination states. Automated checks reported zero confirmed axe violations in the audited states.
- One axe `color-contrast` item remains `incomplete` because the page uses gradient backgrounds; this is not a confirmed violation. Targeted manual contrast calculations for reported header/intro text passed the 4.5:1 threshold, but this is not a complete manual accessibility audit.
- PR #62 added a deterministic offline regression for HTML/script-like strings in untrusted Blockscout sender, decoded-method, and token-name fields. The test verifies values render as literal text and injected elements/handlers do not execute. This is targeted regression coverage, not proof of complete XSS immunity.

### Next release-readiness work

1. Perform a manual visual review of the deployed site at desktop and mobile widths, including transaction lookup, address lookup, ERC-20 filters/pagination/CSV, and market panels.
2. Review API failure and recovery states against Blockscout and Kraken behavior, including timeout, rate limiting, server errors, and partial market-data failure.
3. Complete a focused security review of external links, DOM sinks, API-derived content, dependency/workflow permissions, and hosting headers. Do not describe this as a penetration test unless one is actually performed.
4. Keep the MVP static and read-only: no wallet connection, private keys, seed phrases, signing, or transaction submission.
5. Select a project license only after the owner chooses one; do not add a license by assumption.

### Session record

- Date: 2026-11-24.
- Base main SHA: `66515185728186c80ad4227faf02066967a0ebf2`.
- Documentation-only branch: `docs/checkpoint-post-pr62-2026-11-24`.
- Scope: refresh this checkpoint from verified GitHub state; no application code, workflows, or deployment settings changed.
- Next action: continue the MVP 1.0 release-readiness audit, beginning with manual review of the deployed experience and its failure/recovery states.

---

## Authoritative state refresh — 2026-11-24, after PR #66

This section supersedes earlier checkpoint snapshots wherever they conflict. GitHub state was refreshed from the live repository after PR #66 merged.

### Current repository state

- Current `main` SHA: `05e54389ab1b1796e65e2797b6c84f6578a6cffb`.
- Latest main commit: `Keep address results available when activity endpoints fail (#66)`.
- Published site: https://sitnics159-crypto.github.io/crypto-project-2026/
- PR #60, `Refresh development checkpoint after PR #59`, remains open and intentionally untouched. Its branch `docs/checkpoint-after-pr59-2026-11-24` is now diverged from current main: 2 commits ahead and 6 commits behind. Its content is superseded by later checkpoint refreshes; do not merge it as-is.
- PR #61, `Report details for incomplete axe accessibility checks`, MERGED — `2a44e1658a43b89c9c3544b61db923e6766568f4`.
- PR #62, `Test inert rendering of untrusted Blockscout data`, MERGED — `66515185728186c80ad4227faf02066967a0ebf2`.
- PR #63, `Refresh development checkpoint after PR #62`, MERGED — `3b3bbad1dc725cbbfd3441a2b9c32c218f446493`.
- PR #64, `Test address lookup recovery after API failures`, MERGED — `138462532a8101a2dab34493f95e1ca293fa3f51`.
- PR #65, `Identify stale market values after refresh failures`, MERGED — `c9b169118369fc3e9c330786281f7e230e940718`.
- PR #66, `Keep address results available when activity endpoints fail`, MERGED — `05e54389ab1b1796e65e2797b6c84f6578a6cffb`.
- Issue #35 remains CLOSED; deterministic offline tests and live integration smoke checks are already separated. Do not repeat or reopen this task.

### Changes delivered by PRs #64–#66

- PR #64 added deterministic regression coverage for address lookup recovery after HTTP 5xx responses. It verifies that loading state clears, the submit button is restored, and a successful retry replaces the error state.
- PR #65 preserves the last successful BTC/ETH market snapshot after refresh failures and clearly labels the displayed values as potentially stale, including the last successful timestamp. Regression coverage includes HTTP 429, HTTP 5xx, and timeout failures.
- PR #66 keeps the address overview available when transaction activity or ERC-20 activity endpoints fail independently. A successfully loaded activity section remains visible while the failed section shows a localized status; the UI does not present partial activity as complete.
- These changes improve resilience but do not replace a full manual review of API failure/recovery behavior.

### CI and GitHub Pages on current main

All four latest push checks completed successfully on exact main SHA `05e54389ab1b1796e65e2797b6c84f6578a6cffb`:

- Validate static site — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45426840485
- Deterministic offline tests — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45426840666
- Browser smoke test — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45426840629
- GitHub Pages deployment — SUCCESS: https://github.com/sitnics159-crypto/crypto-project-2026/actions/runs/45426840440

These results verify the listed automated jobs and deployment action. They do not establish that a human has visually reviewed the live site or completed a full security assessment.

### Current open work and release-readiness queue

1. Manually review the deployed site at mobile width 390px and desktop widths. Inspect transaction/address lookup, address activity sections, ERC-20 filters/pagination/CSV, and BTC/ETH market panels.
2. Verify the visible stale-market notice and partial-address-activity error states in the browser, including recovery after retry.
3. Complete focused keyboard and assistive-technology review; axe has one `color-contrast` incomplete item caused by gradient backgrounds. This is not a confirmed violation. Previously calculated contrast ratios for the reported header/intro text passed 4.5:1, but that targeted calculation is not a complete manual accessibility audit.
4. Continue the focused security review of external links, DOM sinks, API-derived content, dependency/workflow permissions, and hosting headers. Do not describe this as a penetration test unless one is actually performed.
5. Preserve the static, read-only MVP boundary: no wallet connection, private keys, seed phrases, signing, or transaction submission.
6. Select a project license only after the owner chooses one; do not add a license by assumption.

### Session record — post PR #66

- Date: 2026-11-24.
- Verified base main SHA: `05e54389ab1b1796e65e2797b6c84f6578a6cffb`.
- Documentation-only branch: `docs/checkpoint-post-pr66-2026-11-24`.
- Scope: update this checkpoint with merged PRs #63–#66, current main SHA, CI results, and remaining release-readiness work. No application code, workflow configuration, deployment settings, or main-branch changes are included.
- PR #60 was not modified or closed; its disposition remains separate.
- Next action: complete the manual mobile/desktop visual review and verify the new API failure/recovery UI states.


### Focused source and CI security review — 2026-11-24

Reviewed the current `main` source at `05e54389ab1b1796e65e2797b6c84f6578a6cffb`, including `index.html`, the four GitHub Actions workflows, `SECURITY.md`, and the deterministic regression tests.

Confirmed in the inspected source:

- No occurrences of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval()`, or `new Function()` were found in `index.html`.
- API-derived labels, hashes, token names, method strings, status messages, and rendered values are inserted through `textContent` or created as DOM nodes; the code does not use API-provided strings as HTML markup.
- External links opened in a new tab use `rel="noopener noreferrer"`. Dynamic Blockscout links use fixed HTTPS origins and URL-encoded identifiers; the CSV download uses a locally created Blob URL.
- Browser data requests in the inspected application code target the fixed Blockscout Sepolia and Kraken public API origins. No wallet connection, signing, transaction submission, private-key, or seed-phrase flow was found in the inspected page.
- The three test workflows declare `contents: read`; the separate Pages deployment workflow has the additional Pages/id-token permissions required for deployment. Actions are pinned to full commit SHAs in the inspected workflows.
- The offline regression suite contains a malicious-markup fixture for Blockscout-provided transaction, method, and token strings and asserts that no injected elements or script execution occur. This is targeted regression evidence, not proof of complete XSS immunity.

Remaining security limitations and follow-up:

- This was a focused static source/configuration review, not a penetration test, dependency audit, or independent security assessment.
- GitHub Pages response headers and any effective Content-Security-Policy/security headers have not yet been verified from the deployed response. Treat hosting-header review as open.
- Dependency reproducibility and transitive dependency risk were not fully assessed; the CI workflows install pinned direct Playwright/axe versions without a committed lockfile.
- Continue manual review of deployed behavior and hosting configuration before declaring release readiness.

Scope of this checkpoint update: documentation only. No application code, workflow, Pages configuration, repository settings, or `main` changes.
