import { pathToFileURL } from 'node:url';

const TOKEN_URL = 'https://api-m.sandbox.paypal.com/v1/oauth2/token';

// Authentication probe only. No order, capture, payout, balance or database calls.
export async function checkPayPalSandbox({ env = process.env, fetchImpl = fetch } = {}) {
  const result = (status) => ({ provider: 'paypal', mode: 'sandbox', status, liveEnabled: false, fundsMoved: false });
  if (env.PAYPAL_MODE !== 'sandbox') return result('sandbox_not_enabled');
  const id = env.PAYPAL_SANDBOX_CLIENT_ID;
  const secret = env.PAYPAL_SANDBOX_CLIENT_SECRET;
  if (![id, secret].every(v => typeof v === 'string' && v.trim() && !/[\s:]/.test(v))) {
    return result('credentials_missing_or_invalid');
  }
  try {
    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    });
    if (!response.ok) return result(response.status === 401 || response.status === 403 ? 'credentials_rejected' : 'provider_error');
    const body = await response.json();
    if (!body || typeof body.access_token !== 'string' || !body.access_token.trim() ||
      typeof body.token_type !== 'string' || body.token_type.toLowerCase() !== 'bearer') {
      return result('unexpected_response');
    }
    return result('sandbox_authenticated');
  } catch {
    return result('provider_unreachable');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await checkPayPalSandbox();
  console.log(JSON.stringify(report));
  if (report.status !== 'sandbox_authenticated') process.exitCode = 1;
}
