warning: in the working copy of 'commercial/NEON_AUTH_PREVIEW.md', LF will be replaced by CRLF the next time Git touches it
# Neon Auth account preview

The public site's pricing section links to the existing API server's same-origin account page. Enable the account only on a dedicated preview instance. Existing Sepolia, Mainnet and payment routes use their current settings.

## Preview configuration

1. Use Managed Better Auth on an isolated Neon branch on the Free plan. Add the exact HTTPS account server origin to that branch's trusted domains. Localhost is suitable for local browser checks when allowed on the branch. Enable the email OTP flow for email verification.
2. Apply [032_neon_identities.sql](../commercial/migrations/032_neon_identities.sql) to the preview database after the existing commercial schema. Grant an existing dedicated preview login `USAGE` on `commercial` and `SELECT` on `commercial.neon_identities` and `commercial.subscriptions`. Use that read-only login for the account API.
3. Run `npm ci` and `npm run build:account`. Start the existing `node server/sepolia-http.mjs` entry point with these settings.

| Variable | Preview value |
| --- | --- |
| `COMMERCIAL_NEON_ACCOUNT` | `true` |
| `COMMERCIAL_ACCOUNT_ORIGIN` | Exact account server origin, with no trailing slash |
| `NEON_AUTH_BASE_URL` | Preview branch's Managed Auth base URL, including its database/auth path |
| `NEON_AUTH_COOKIE_SECRET` | Random server-only secret with at least 32 characters |
| `COMMERCIAL_ACCOUNT_DATABASE_URL` | Dedicated read-only preview connection string |

The account loads a fresh session from Neon Auth before every subscription lookup and requires a verified email. The lookup uses the configured Auth base URL and the session's immutable user ID. Create the link as a trusted database operator after independently verifying ownership of both accounts. For a preview fixture, select the subject from the branch's `neon_auth."user"` table and use the fixture's existing UUID from `commercial.users`. Insert those identifiers and the branch Auth base URL into `commercial.neon_identities (issuer, subject, user_id)` with a parameterized query. A verified user without a current linked subscription sees Free. The account is read-only. Test billing and any future entitlement enforcement remain on their existing paths.

Disable the account by removing the opt-in flag. Keep the additive mapping table for rollback compatibility. Secrets belong in the runtime environment.

## Catalog rollout

The account accepts all five launch plan IDs. Deploy the account code before applying the catalog migration. On the target database, apply `021_launch_catalog.sql` if the launch catalog is absent, then apply `033_subscriptions_launch_catalog.sql` once. The migration switches the subscription plan constraint to the launch catalog. It leaves existing subscription rows, identity links, invoice constraints and historical amounts in place. Deploying the code alone leaves the current database rules in place.

Keep checkout disabled. The legacy invoice catalog does not support Basic or Enterprise. The older account version shows Free for those two plans, so check for assigned launch-only plans before reverting the account code or switching the subscription constraint back.

## Link an existing commercial user

Set `NEON_AUTH_BASE_URL` and `COMMERCIAL_OPERATOR_DATABASE_URL` for the same Neon branch. Use a trusted operator connection with permission to read the verified Neon account and insert the mapping. Keep this connection separate from the account server's read-only login. Independently verify that the two IDs belong to the same account owner before applying.

```sh
node scripts/link-neon-account.mjs --subject <Neon-user-UUID> --user-id <commercial-user-UUID>
node scripts/link-neon-account.mjs --subject <Neon-user-UUID> --user-id <commercial-user-UUID> --apply
```

The first command previews the requested link in a read-only transaction. Apply adds the mapping for the two existing records. Subscription plans and payment records are outside the command's scope.

## Test evidence

- Local Node suite covering commercial modules and HTTP server regressions reported 101 passed, 1 skipped, and 0 failed. The account tests cover absent or mismatched sessions, unverified identity, provider errors, wrong password, account isolation, post-logout denial, fixed origins, allowed paths and methods, request size, and default-off routing. Existing subscription unit tests cover dates and inactive statuses.
- The managed provider was tested from a real headless browser against a local instance of the existing HTTP server and an isolated Neon Free branch. Registration, rejected unverified sign-in, wrong and valid passwords, restored session after reload, sign-out and Free status passed. The fixture was marked verified in the preview database, so that run did not exercise delivery or OTP redemption. In a follow-up, Neon Auth issued a code and rejected an incorrect code. The user received the real email, redeemed the code in the local test cabinet, and the server confirmed verified sign-in and a Free subscription response.
- The mapping migration was exercised against the isolated Neon Postgres branch. The database enforced uniqueness for issuer/subject and for issuer/commercial user and prevented cross-issuer subscription lookup.
- A second browser run used the actual server account setup, Neon Auth and a dedicated read-only Neon Postgres login together. The owner saw Pro, a separate verified account saw Free, and both lost API access after signing out. The synthetic subscription, identity mapping and temporary database login were removed, and the isolated compute was suspended.
- The browser bundle built successfully. `npm audit --audit-level=moderate` reported zero known dependency vulnerabilities.
- Production deployment, production email delivery, and live billing are outside this preview. The public site's account link becomes usable when the destination server has the account enabled.
