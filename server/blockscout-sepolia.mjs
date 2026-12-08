import { readBoundedJson } from './bounded-json.mjs';
const upstreamBase = 'https://api.blockscout.com/11155111/api/v2';
import { trackingParameters, routes, validParameter } from './blockscout-validation.mjs';

function failure(status, message, headers = {}) {
  return Response.json({ message }, { status, headers: { ...headers, 'cache-control': 'no-store' } });
}

// Log only fixed diagnostic categories, never provider payloads or request data.
function diagnosticFailure(reason, ...args) {
  try { console.warn(JSON.stringify({ event: 'api_failure_detail', network: 'sepolia', status: args[0], reason })); } catch {}
  return failure(...args);
}

export function createBlockscoutHandler({ apiKey, fetchUpstream = fetch, now = Date.now, reserveStart } = {}) {
  let recentRequests = [];
  const pending = new Map(), cache = new Map();
  let cacheBytes = 0, providerRetryUntil = 0;
  const maxCacheBytes = 2 * 1024 * 1024;
  const clone = result => new Response(result.body, {status:result.status,headers:result.headers});
  function remember(key,result){
    const size=Buffer.byteLength(result.body);
    if(size>maxCacheBytes)return;
    while(cache.size>=64||cacheBytes+size>maxCacheBytes){const first=cache.keys().next().value;cacheBytes-=cache.get(first).size;cache.delete(first);}
    cache.set(key,{result,size,until:now()+2000});cacheBytes+=size;
  }

  return async function handle(request) {
    if (request.method !== 'GET') return failure(405, 'Method not allowed', { allow: 'GET' });
    const input = new URL(request.url);
    const route = routes.find(entry => entry.pattern.test(input.pathname));
    if (!route) return failure(404, 'Unknown Sepolia operation');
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

    if (!apiKey) return diagnosticFailure('NOT_CONFIGURED', 503, 'Data service is not configured');
    upstream.searchParams.sort();
    const key = upstream.href;
    if(request.signal.aborted)return diagnosticFailure('REQUEST_CANCELLED',502,'Provider response unavailable');
    const cached = cache.get(key);
    if(cached){if(cached.until>now())return clone(cached.result);cacheBytes-=cached.size;cache.delete(key);}
    let entry=pending.get(key);
    if(entry?.controller.signal.aborted)return failure(503,'Service busy',{'retry-after':'2'});
    if(!entry){
      if(pending.size>=10)return failure(503,'Service busy',{'retry-after':'2'});
      if(providerRetryUntil>now())return failure(429,'Provider rate limit reached',{'retry-after':String(Math.ceil((providerRetryUntil-now())/1000))});
      const controller=new AbortController();
      entry={controller,waiters:0};
      const current=entry;
      pending.set(key,current);
      current.task=Promise.resolve().then(async()=>{
        const response=await load(controller.signal);
        const result={body:await response.text(),status:response.status,headers:Object.fromEntries(response.headers)};
        if(result.status===200&&!controller.signal.aborted)remember(key,result);
        return result;
      }).finally(()=>{if(pending.get(key)===current)pending.delete(key);});
    }
    entry.waiters++;
    let abort;
    try{
      const cancelled=new Promise(resolve=>{
        abort=()=>resolve(null);
        request.signal.addEventListener('abort',abort,{once:true});
        if(request.signal.aborted)abort();
      });
      const result=await Promise.race([entry.task,cancelled]);
      return result?clone(result):failure(502,'Request cancelled');
    }finally{
      request.signal.removeEventListener('abort',abort);
      if(--entry.waiters===0&&pending.get(key)===entry)entry.controller.abort();
    }

    async function load(sharedSignal){
    if (reserveStart) {
      try {
        if (!await reserveStart()) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
      } catch {
        return diagnosticFailure('LIMIT_SERVICE_UNAVAILABLE', 503, 'Request limit service unavailable');
      }
    } else {
      const time = now();
      recentRequests = recentRequests.filter(started => time - started < 1000);
      if (recentRequests.length >= 5) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
      recentRequests.push(time);
    }
    upstream.searchParams.set('apikey', apiKey);

    const deadline = AbortSignal.timeout(10000);
    const signal = AbortSignal.any([sharedSignal,deadline]);
    try {
      signal.throwIfAborted();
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
        const dateDelay = retry ? Date.parse(retry) - now() : NaN;
        const seconds = retry && /^\d{1,10}$/.test(retry) ? Math.max(1, Number(retry)) :
          Number.isFinite(dateDelay) && /GMT$/i.test(retry) ? Math.max(1, Math.ceil(dateDelay / 1000)) : 1;
        providerRetryUntil=Math.max(providerRetryUntil,now()+seconds*1000);
        return diagnosticFailure('PROVIDER_LIMIT', 429, 'Provider rate limit reached', { 'retry-after': String(seconds) });
      }
      if (!response.ok) return diagnosticFailure('PROVIDER_HTTP_FAILURE', 502, 'Provider request failed');
      return Response.json(await readBoundedJson(response), { headers: { 'cache-control': 'no-store' } });
    } catch {
      const reason = signal.aborted && signal.reason === deadline.reason && deadline.aborted
        ? 'PROVIDER_TIMEOUT' : sharedSignal.aborted ? 'REQUEST_CANCELLED' : 'PROVIDER_RESPONSE_UNAVAILABLE';
      return diagnosticFailure(reason, 502, 'Provider response unavailable');
    }
    }
  };
}
