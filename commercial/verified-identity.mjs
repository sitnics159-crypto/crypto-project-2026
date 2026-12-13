// Server-side boundary only. verifyCredential must cryptographically verify
// signature, issuer, audience, expiry and replay protections before returning claims.
// resolveIdentity must use a trusted issuer/subject mapping, never request user IDs.
export function createVerifiedIdentity({verifyCredential,resolveIdentity,issuer,audience}={}) {
  return async function authenticate(request) {
    try {
      if (typeof verifyCredential !== 'function' || typeof resolveIdentity !== 'function' ||
          typeof issuer !== 'string' || !issuer || typeof audience !== 'string' || !audience) return null;
      const claims = await verifyCredential(request);
      if (!claims || claims.iss !== issuer || claims.aud !== audience ||
          typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 ||
          !Number.isSafeInteger(claims.exp) || claims.exp <= Math.floor(Date.now()/1000)) return null;
      const identity = await resolveIdentity(issuer,claims.sub);
      if (typeof identity?.userId !== 'string' || identity.userId.length !== 36 ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identity.userId)) return null;
      return {userId:identity.userId};
    } catch { return null; }
  };
}
