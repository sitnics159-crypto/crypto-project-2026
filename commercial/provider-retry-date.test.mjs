import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBlockscoutHandler } from '../server/blockscout-sepolia.mjs';

test('provider HTTP-date cooldown blocks distinct uncached requests until expiry', async () => {
  let now = Date.UTC(2026, 11, 8, 9, 0, 0), calls = 0;
  const handler = createBlockscoutHandler({
    apiKey: 'fixture', now: () => now,
    fetchUpstream: async () => {
      calls++;
      return calls === 1
        ? new Response(null, {status:429,headers:{'Retry-After':new Date(now+10000).toUTCString()}})
        : Response.json({ok:true});
    }
  });
  const request = digit => new Request('http://localhost/addresses/0x'+digit.repeat(40));
  const first = await handler(request('1'));
  assert.equal(first.status,429);
  assert.equal(first.headers.get('retry-after'),'10');
  now += 9000;
  const blocked = await handler(request('2'));
  assert.equal(blocked.status,429);
  assert.equal(blocked.headers.get('retry-after'),'1');
  assert.equal(calls,1);
  now += 1000;
  assert.equal((await handler(request('2'))).status,200);
  assert.equal(calls,2);
});
