import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlockscoutHandler } from '../server/blockscout-sepolia.mjs';
import { createMainnetHandler } from '../server/blockscout-mainnet.mjs';

test('fixed diagnostic codes and no sensitive request data', async () => {
  const records = [];
  const original = console.warn;
  console.warn = line => records.push(JSON.parse(line));
  const key = 'synthetic-secret-never-log';
  const address = '0x' + 'ab'.repeat(20);
  const url = 'http://localhost/addresses/' + address;
  try {
    for (const [network, create] of [['sepolia', createBlockscoutHandler], ['mainnet', createMainnetHandler]]) {
      const cases = [
        ['NOT_CONFIGURED', 503, { apiKey: undefined }],
        ['NETWORK_LIMIT', 429, { reserveStart: () => false }],
        ['LIMIT_SERVICE_UNAVAILABLE', 503, { reserveStart: () => { throw Error(key); } }],
        ['PROVIDER_LIMIT', 429, { fetchUpstream: async () => new Response(key, {status: 429, headers: {'retry-after': '3'}}) }],
        ['PROVIDER_HTTP_FAILURE', 502, { fetchUpstream: async () => new Response(key, {status: 500}) }],
        ['PROVIDER_RESPONSE_UNAVAILABLE', 502, { fetchUpstream: async () => { throw Error(key); } }],
        ['REQUEST_CANCELLED', 502, { fetchUpstream: async (_url, {signal}) => { signal.throwIfAborted(); } }, true]
      ];
      for (const [reason, status, options, cancelled] of cases) {
        const controller = new AbortController();
        if (cancelled) controller.abort(Error(key));
        const handler = create({ enabled: true, apiKey: key, ...options });
        const response = await handler(new Request(url, {signal: controller.signal}));
        assert.equal(response.status, status);
        assert.deepEqual(records.pop(), {event: 'api_failure_detail', network, status, reason});
        if (network === 'mainnet' && reason === 'PROVIDER_HTTP_FAILURE') {
          assert.deepEqual(records.pop(), {event: 'mainnet_provider_status', status: 500, operation: 'address'});
        }
        assert.equal(records.length, 0);
        if (reason === 'PROVIDER_LIMIT') assert.equal(response.headers.get('retry-after'), '3');
      }
    }
  } finally { console.warn = original; }
});

test('provider timeout preserves HTTP contract and emits fixed reason', async () => {
  const originalWarn = console.warn;
  const originalTimeout = AbortSignal.timeout;
  const records = [];
  console.warn = line => records.push(JSON.parse(line));
  // Replace the deadline with an already-expired signal, without sleeping or network.
  AbortSignal.timeout = ms => {
    assert.equal(ms, 10000);
    return AbortSignal.abort(new DOMException('synthetic private detail', 'TimeoutError'));
  };
  try {
    for (const [network, create] of [['sepolia', createBlockscoutHandler], ['mainnet', createMainnetHandler]]) {
      const handler = create({
        enabled: true, apiKey: 'synthetic-secret',
        fetchUpstream: async (_url, {signal}) => { signal.throwIfAborted(); }
      });
      const response = await handler(new Request('http://localhost/addresses/0x' + 'ab'.repeat(20)));
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), {message: 'Provider response unavailable'});
      assert.deepEqual(records.pop(), {event: 'api_failure_detail', network, status: 502, reason: 'PROVIDER_TIMEOUT'});
      assert.equal(records.length, 0);
    }
  } finally {
    AbortSignal.timeout = originalTimeout;
    console.warn = originalWarn;
  }
});

test('HTTP server rejects excess active requests and recovers', {timeout: 15000}, async () => {
  const { createSepoliaHttpServer } = await import('../server/sepolia-http.mjs');
  const records = [];
  const original = console.warn;
  let tick = 0;
  let started = 0;
  let release;
  let ready;
  const gate = new Promise(resolve => { release = resolve; });
  const allStarted = new Promise(resolve => { ready = resolve; });
  const server = createSepoliaHttpServer({
    apiKey: 'synthetic-secret',
    now: () => (tick += 1000),
    fetchUpstream: async () => {
      if (++started === 10) ready();
      await gate;
      return Response.json({ok: true});
    }
  });
  console.warn = line => records.push(JSON.parse(line));
  const pending = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = i => 'http://127.0.0.1:' + server.address().port + '/api/sepolia/addresses/0x' + i.toString(16).padStart(40,'0');
    for (let i = 0; i < 10; i++) pending.push(fetch(url(i), {signal: AbortSignal.timeout(12000)}));
    await Promise.race([allStarted, new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Error('Requests did not reach upstream')), 5000);
      timer.unref();
    })]);
    const excess = await fetch(url(10));
    assert.equal(excess.status, 503);
    assert.equal(excess.headers.get('retry-after'), '2');
    assert.deepEqual(await excess.json(), {error: 'Service busy'});
    assert.deepEqual(records, [{event: 'api_failure', network: 'sepolia', status: 503, reason: 'ACTIVE_LIMIT'}]);
    release();
    for (const response of await Promise.all(pending)) {
      assert.equal(response.status, 200);
      await response.text();
    }
    assert.equal((await fetch(url(10))).status, 200);
  } finally {
    release();
    await Promise.allSettled(pending);
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    console.warn = original;
  }
});
