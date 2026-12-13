import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createBlockscoutHandler } from '../server/blockscout-sepolia.mjs';
import { createSharedRateLimit } from '../server/shared-rate-limit.mjs';

test('two Sepolia handlers share a five-request rolling limit and fail closed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'sepolia-limit-'));
  const path = join(directory, 'quota.sqlite');
  const databases = [];
  try {
    databases.push(new DatabaseSync(path));
    databases.push(new DatabaseSync(path));
    databases[0].exec(readFileSync(new URL(
      '../server/migrations/0000_blockscout_request_window.sql', import.meta.url
    ), 'utf8'));
    let time = 1000;
    let upstreamCalls = 0;
    const handlers = databases.map(db => createBlockscoutHandler({
      apiKey: 'test-key', now: () => time,
      reserveStart: createSharedRateLimit({
        prepare: sql => ({ bind: (...args) => ({ first: () => db.prepare(sql).get(...args) }) })
      }, () => time),
      fetchUpstream: async () => {
        upstreamCalls++;
        return Response.json({});
      }
    }));
    const request = i => new Request('https://example.test/addresses/0x' + i.toString(16).padStart(40,'0'));
    const responses = await Promise.all(Array.from({ length: 6 }, (_, i) =>
      handlers[i % 2](request(i))
    ));
    assert.deepEqual(responses.map(response => response.status), [200, 200, 200, 200, 200, 429]);
    assert.equal(responses[5].headers.get('retry-after'), '1');
    time = 1999;
    assert.equal((await handlers[1](request(5))).status, 429);
    time = 2000;
    assert.equal((await handlers[1](request(5))).status, 200);
    databases[0].exec('DROP TABLE blockscout_request_window');
    assert.equal((await handlers[0](request(6))).status, 503);
    assert.equal(upstreamCalls, 6);
  } finally {
    for (const db of databases) db.close();
    rmSync(directory, { recursive: true });
  }
});


test('both networks cancel unused provider error bodies and recover', async () => {
  const { createBlockscoutHandler } = await import('../server/blockscout-sepolia.mjs');
  const { createMainnetHandler } = await import('../server/blockscout-mainnet.mjs');
  for (const factory of [createBlockscoutHandler, createMainnetHandler]) {
    let cancelled = 0;
    let status = 404, time=1000;
    const handler = factory({ now:()=>time, enabled: true, apiKey: 'test-key', reserveStart: () => true, fetchRpc: async () => { throw new Error('RPC unavailable'); }, fetchUpstream: async () => status === 200 ? Response.json({ ok: true }) : new Response(new ReadableStream({ cancel() { cancelled++; } }), { status, headers: { 'retry-after': '3' } }) });
    for (const code of [404, 429, 500]) {
      status = code;
      const response = await handler(new Request('http://localhost/addresses/0x' + 'a'.repeat(40)));
      assert.equal(response.status, code === 500 ? 502 : code);
      if (code === 429) {assert.equal(response.headers.get('retry-after'), '3');time+=3000;}
      await response.text();
    }
    assert.equal(cancelled, 3);
    status = 200;
    const response = await handler(new Request('http://localhost/addresses/0x' + 'a'.repeat(40)));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  }
});


test('network quotas reserve capacity for both networks and reset on rolling boundary', async () => {
 const { createNetworkStartLimits } = await import('../server/sepolia-http.mjs');
 let time = 1000;
 for (const [first, second, cap1, cap2] of [['sepolia','mainnet',3,2],['mainnet','sepolia',2,3]]) {
  const reserve = createNetworkStartLimits(() => time);
  for(let i=0;i<cap1;i++) assert.equal(reserve(first),true);
  assert.equal(reserve(first),false);
  for(let i=0;i<cap2;i++) assert.equal(reserve(second),true);
  assert.equal(reserve(second),false);
  time += 999;
  assert.equal(reserve(first),false);
  time++;
  assert.equal(reserve(first),true);
  assert.equal(reserve(second),true);
  assert.equal(reserve('unknown'),false);
 }
});
