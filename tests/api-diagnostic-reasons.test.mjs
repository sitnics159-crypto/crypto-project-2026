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
        assert.equal(records.length, 0);
        if (reason === 'PROVIDER_LIMIT') assert.equal(response.headers.get('retry-after'), '3');
      }
    }
  } finally { console.warn = original; }
});
