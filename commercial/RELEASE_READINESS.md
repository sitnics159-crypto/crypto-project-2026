# Commercial release acceptance gate

Status: NO GO for real payments. Passing sandbox CI is necessary but not sufficient.

| Control | Evidence | Remaining acceptance condition |
|---|---|---|
| Order binding and idempotency | Sandbox checkout integration, PRs 269–295 | Provider-authenticated real receipt, canonical payment identity, exact amount and currency |
| Recovery reconciliation | PRs 295–297 | Production migration rehearsal, legacy reconciliation, least privilege |
| Signed recovery authorization | PRs 298–303 | Independent trusted signing key, durable external journal, production enforcement |
| Crash and backup recovery | PRs 277–300 | Restore rehearsal with independent journal and verified recovery objectives |
| Journal outage | PRs 302–303 | Bounded timeout, fail-closed enforcement on every financial writer, fresh authorization after recovery |
| Payment providers | Not established by sandbox CI | Merchant approval, verified webhook credentials, settlement and refund test |
| Legal and operational readiness | Not established by CI | Jurisdiction eligibility, customer terms, privacy, tax and accounting review |

## Release sequence
1. Run existing commercial and checkout CI matrices on the exact candidate commit.
2. Rehearse migrations and restore on isolated non-production data; reconcile every payment and activation.
3. Verify least-privilege roles and independent journal availability, key rotation and revocation.
4. Verify provider approval and credentials without exposing secrets.
5. Obtain explicit authorization for a controlled real payment and refund; reconcile settlement.
6. Enable real payment acceptance only after documented evidence for every gate. Otherwise remain sandbox-only.

No production database changes, provider activation or spending are authorized by this document.

## December 4, 2026 — transition to implementation

Target launch: December 25, 2026; fallback December 31. These are targets, not approval to accept money.

- PRs 305–309: migration preservation, independent test-cluster restore, signed SHA-256 manifest and simulated trusted checkpoint verified in CI. No production restore or external checkpoint store established.
- PR 310: independent restored-cluster activation denial verified in CI (17/17 checks), merged as 920189d. Production enforcement remains unverified.
- Freeze expansion of nonessential sandbox tests after this checkpoint. Keep required CI and targeted regression tests for implementation changes.

| Implementation milestone | Required evidence before real payments |
|---|---|
| Production database | Isolated migration rehearsal, verified backup and restore, reconciled legacy records, restricted runtime roles |
| Recovery controls | Trusted external checkpoint/journal, managed signing keys, enforced financial gate and recovery procedure |
| Provider integration | Merchant eligibility and approval, authenticated receipts, canonical order binding, settlement and refund reconciliation |
| Commercial experience | Published terms and privacy policy, pricing, checkout and subscription acceptance tests |
| Final go/no-go | Exact release commit, production configuration checks, documented controlled payment/refund and operational sign-off |

Work on free infrastructure where feasible; do not incur costs or initiate real transfers without authorization. If any real-payment gate remains unmet, keep payment acceptance disabled and consider a clearly labeled non-payment public launch.
