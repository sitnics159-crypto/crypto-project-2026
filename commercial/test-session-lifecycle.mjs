import { generateSessionToken, hashSessionToken } from './session-token.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sandbox only. authenticate must independently verify identity.
// db must be a trusted server-side autocommit query adapter.
export function createTestSessionLifecycle({ db, authenticate } = {}) {
  return {
    async issue(request) {
      try {
        if (typeof authenticate !== 'function') return null;
        const identity = await authenticate(request);
        if (typeof identity?.userId !== 'string' || !UUID.test(identity.userId)) return null;
        const { token, tokenHash } = generateSessionToken();
        const result = await db.query(
          "INSERT INTO commercial.test_customer_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour') RETURNING expires_at",
          [tokenHash, identity.userId]
        );
        if (result.rowCount !== 1) return null;
        return { token, expiresAt: result.rows[0].expires_at };
      } catch { return null; }
    },
    async revoke(token) {
      try {
        const hash = hashSessionToken(token);
        const result = await db.query(
          "UPDATE commercial.test_customer_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL",
          [hash]
        );
        return result.rowCount === 1;
      } catch { return false; }
    }
  };
}
