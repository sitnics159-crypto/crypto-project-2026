import { readBoundedJson } from './bounded-json.mjs';
const upstreamBase = 'https://api.blockscout.com/1/api/v2';
import { trackingParameters, routes, validParameter } from './blockscout-validation.mjs';

function failure(status, message, headers = {}) {
  return Response.json({ message }, { status, headers: { ...headers, 'cache-control': 'no-store' } });
}

// Log only fixed diagnostic categories, never provider payloads or request data.
function diagnosticFailure(reason, ...args) {
  try { console.warn(JSON.stringify({ event: 'api_failure_detail', network: 'mainnet', status: args[0], reason })); } catch {}
  return failure(...args);
}

export function createMainnetHandler({ enabled = false, apiKey, fetchUpstream = fetch, now = Date.now, reserveStart } = {}) {
  let recentRequests = [];

  return async function handle(request) {
    if (request.method !== 'GET') return failure(405, 'Method not allowed', { allow: 'GET' });
    const input = new URL(request.url);
    const route = routes.find(entry => entry.pattern.test(input.pathname));
    if (!route) return failure(404, 'Unknown Mainnet operation');
    const tokenPage = input.pathname.endsWith('/token-balances');
    const upstream = new URL(upstreamBase + (tokenPage ? input.pathname.replace(/\/token-balances$/, '/tokens') : input.pathname));

    for (const [name, value] of input.searchParams) {
      if (trackingParameters.has(name)) continue;
      if (upstream.searchParams.has(name) || !route.query.includes(name) ||
          !validParameter(name, value)) {
        return failure(400, 'Invalid request parameter');
      }
      upstream.searchParams.set(name, value);
    }

    if (input.pathname.endsWith('/token-transfers')) upstream.searchParams.set('type', 'ERC-20');

    if (enabled !== true || !apiKey) return diagnosticFailure('NOT_CONFIGURED', 503, 'Data service is not configured');
    if (reserveStart) {
      try {
        if (!await reserveStart()) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
      } catch {
        return diagnosticFailure('LIMIT_SERVICE_UNAVAILABLE', 503, 'Request limit service unavailable');
      }
    } else {
      const time = now();
      recentRequests = recentRequests.filter(started => time - started < 1000);
      if (recentRequests.length >= 2) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
      recentRequests.push(time);
    }
    if (tokenPage) upstream.searchParams.set('type', 'ERC-20');
    upstream.searchParams.set('apikey', apiKey);

    // Large token balance lists can require more time than ordinary requests.
    // Keep the response size cap, rate limiter and cancellation intact.
    const deadline = AbortSignal.timeout(input.pathname.endsWith('/token-balances') ? 30000 : 10000);
    const signal = AbortSignal.any([request.signal, deadline]);
    try {
      const response = await fetchUpstream(upstream, {
        headers: { accept: 'application/json' },
        redirect: 'error',
        signal
      });
      if (!response.ok && response.body) {
        // Release unused upstream bodies without delaying the error response.
        void response.body.cancel().catch(() => {});
      }
      if (response.status === 404) return failure(404, 'Data not found');
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d{1,10}$/.test(retry) ? Math.max(1, Number(retry)) : 1;
        return diagnosticFailure('PROVIDER_LIMIT', 429, 'Provider rate limit reached', { 'retry-after': String(seconds) });
      }
      if (!response.ok) {
        // Numeric upstream status only; never expose provider URLs, keys or payloads.
        try { console.warn(JSON.stringify({ event: 'mainnet_provider_status', status: response.status, operation: input.pathname.endsWith('/token-transfers') ? 'token_transfers' : input.pathname.startsWith('/transactions/') ? 'transaction' : 'address' })); } catch {}
        return diagnosticFailure('PROVIDER_HTTP_FAILURE', 502, 'Provider request failed');
      }
      const payload = await readBoundedJson(response);
      if (tokenPage && (!Array.isArray(payload?.items) || !Object.hasOwn(payload, 'next_page_params'))) {
        return diagnosticFailure('PROVIDER_RESPONSE_UNAVAILABLE', 502, 'Provider response unavailable');
      }
      return Response.json(payload, { headers: { 'cache-control': 'no-store' } });
    } catch {
      const reason = signal.aborted && signal.reason === deadline.reason && deadline.aborted
        ? 'PROVIDER_TIMEOUT' : request.signal.aborted ? 'REQUEST_CANCELLED' : 'PROVIDER_RESPONSE_UNAVAILABLE';
      return diagnosticFailure(reason, 502, 'Provider response unavailable');
    }
  };
}
