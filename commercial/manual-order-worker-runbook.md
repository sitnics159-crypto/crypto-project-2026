# Manual order worker launch gate

This is a preparation-only change. Do not apply production SQL, activate payment rails, or enable commercial flags until the owner approves a separate launch.

1. Verify the intended Neon branch, function and schema. Test the order function and worker privileges on an isolated database first.
2. On approval, apply `manual-order-request-v1.sql` and then `manual-order-worker-v1.sql` using an authorized migration identity. The new worker is initially NOLOGIN. Do not grant permissions to the account reader or production identity worker. The worker must have no direct data access, role memberships, schema creation privileges, or permission to execute any other commercial function.
3. Provision the dedicated role login and its credential through the approved secure database administration flow. Never place a password or connection URL in the repository or logs. Save the worker connection separately as `COMMERCIAL_MANUAL_ORDER_DATABASE_URL` in the existing production Render service only after approval; TLS verification is mandatory.
4. Verify the production identity worker separately, then review approved merchant/payment instructions. Only after the preceding controls are demonstrated, explicitly approve `COMMERCIAL_PRODUCTION_IDENTITY_ENABLED=true`, `COMMERCIAL_GOOGLE_AUTH_ENABLED=true`, `COMMERCIAL_GOOGLE_SESSION_ONLY_ENABLED=false` and `COMMERCIAL_MANUAL_ORDERS_ENABLED=true`. Do not turn on any payment processing or automatic settlement flag.
5. Verify a signed-in customer can submit a manual subscription order and receive `awaiting_payment_instructions`, using a test environment first. Verify rejection of anonymous, unverified, banned, stale-session, wrong-origin and malformed requests. A pending order is not revenue, a payment, or an active entitlement.

If the startup query rejects a role, keep the feature disabled. Inspect inherited PUBLIC permissions, role memberships and table privileges; do not bypass the guard. Rollback of the feature is disabling the manual order flag, without modifying customer records or payments.
