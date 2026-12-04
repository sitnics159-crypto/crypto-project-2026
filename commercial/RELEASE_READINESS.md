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
