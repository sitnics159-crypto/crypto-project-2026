// Inject a trusted Google OAuth2Client instance from google-auth-library.
// consumeNonce must atomically consume a server-issued nonce bound to this browser session.
export function createGoogleCredentialVerifier({client,clientId,consumeNonce}={}) {
  return async function verifyCredential(request) {
    try {
      if (typeof client?.verifyIdToken !== 'function' ||
          typeof clientId !== 'string' || !clientId.endsWith('.apps.googleusercontent.com') ||
          typeof consumeNonce !== 'function') return null;
      const token = request?.credential;
      if (typeof token !== 'string' || !token || token.length > 16384) return null;
      const ticket = await client.verifyIdToken({idToken:token,audience:clientId});
      const p = ticket.getPayload();
      if (!p || !['https://accounts.google.com','accounts.google.com'].includes(p.iss) ||
          p.aud !== clientId || (p.azp !== undefined && p.azp !== clientId) ||
          typeof p.sub !== 'string' || !p.sub || p.sub.length > 255 ||
          !Number.isSafeInteger(p.exp) || p.exp <= Math.floor(Date.now()/1000) ||
          typeof p.nonce !== 'string' || !/^[a-f0-9]{64}$/.test(p.nonce)) return null;
      if (await consumeNonce(request,p.nonce) !== true) return null;
      return {iss:'https://accounts.google.com',aud:clientId,sub:p.sub,exp:p.exp};
    } catch { return null; }
  };
}
