import { readBoundedJson } from './bounded-json.mjs';
const upstreamBase = 'https://api.blockscout.com/1/api/v2';
import { trackingParameters, routes, validParameter } from './blockscout-validation.mjs';

function failure(status, message, headers = {}) {
  return Response.json({ message }, { status, headers: { ...headers, 'cache-control': 'no-store' } });
}

export function createMainnetHandler({ enabled = false, apiKey, fetchUpstream = fetch, now = Date.now, reserveStart } = {}) {
  let recentRequests = [];

  return async function handle(request) {
    if (request.method !== 'GET') return failure(405, 'Method not allowed', { allow: 'GET' });
    const input = new URL(request.url);
    const route = routes.find(entry => entry.pattern.test(input.pathname));
    if (!route) return failure(404, 'Unknown Mainnet operation');
    const upstream = new URL(upstreamBase + input.pathname);

    for (const [name, value] of input.searchParams) {
      if (trackingParameters.has(name)) continue;
      if (upstream.searchParams.has(name) || !route.query.includes(name) ||
          !validParameter(name, value)) {
        return failure(400, 'Invalid request parameter');
      }
      upstream.searchParams.set(name, value);
    }

    if (input.pathname.endsWith('/token-transfers')) upstream.searchParams.set('type', 'ERC-20');

    if (enabled !== true || !apiKey) return failure(503, 'Data service is not configured');
    if (reserveStart) {
      try {
        if (!await reserveStart()) return failure(429, 'Try again shortly', { 'retry-after': '1' });
      } catch {
        return failure(503, 'Request limit service unavailable');
      }
    } else {
      const time = now();
      recentRequests = recentRequests.filter(started => time - started < 1000);
      if (recentRequests.length >= 2) return failure(429, 'Try again shortly', { 'retry-after': '1' });
      recentRequests.push(time);
    }
    upstream.searchParams.set('apikey', apiKey);

    try {
      const response = await fetchUpstream(upstream, {
        headers: { accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)])
      });
      if (!response.ok && response.body) {
        // Release unused upstream bodies without delaying the error response.
        void response.body.cancel().catch(() => {});
      }
      if (response.status === 404) return failure(404, 'Data not found');
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d{1,10}$/.test(retry) ? Math.max(1, Number(retry)) : 1;
        return failure(429, 'Provider rate limit reached', { 'retry-after': String(seconds) });
      }
      if (!response.ok) return failure(502, 'Provider request failed');
      return Response.json(await readBoundedJson(response), { headers: { 'cache-control': 'no-store' } });
    } catch {
      return failure(502, 'Provider response unavailable');
    }
  };
}
