# Recovery runbook

Baseline: `10475eb5f27d4b2157aa5cf2f2e1a111db7fecdb` (PR #183). Record the current known-good commit before any recovery.

## Recovery
1. Inspect GitHub Actions and Render deploy/log history; identify the failing component. Do not expose credentials.
2. Restore code through a reviewed revert PR, preserving protected main and required checks. Do not force-push. For urgent backend recovery, use Render's known-good deploy rollback if available; reconcile main before resuming auto-deploy.
3. Confirm GitHub Pages deployment and Render live commit. Render configuration: Node, Frankfurt, free plan, main branch, start `node server/sepolia-http.mjs`, health `/healthz`.
4. Verify required environment variable names against source. Restore values only from owner-controlled secure storage, never GitHub or logs. Keep Mainnet read-only. Do not activate payments.
5. Verify health, Sepolia and Mainnet read-only lookups, pagination, CSV and report output; inspect logs and required CI checks. Record results and recovery time.

## Limits
Git history is not an independent backup. Render rollback is not a database restore. Durable payment data, secret backup and independent repository backup require separate verification. No paid resources or production rollback for drills without approval. Test restoration in an isolated environment first; actual recovery drill remains pending.
