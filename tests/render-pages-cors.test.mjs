import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSepoliaHttpServer } from '../server/sepolia-http.mjs';

test('Sepolia API CORS is restricted to the Pages origin', async (t) => {
  const server = createSepoliaHttpServer({ apiKey: '' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const path = '/api/sepolia/transactions/invalid';
  const allowed = 'https://sitnics159-crypto.github.io';
  for (const origin of [allowed, 'https://example.com', 'null', undefined]) {
    const response = await fetch(base + path, { headers: origin === undefined ? {} : { Origin: origin } });
    assert.equal(response.headers.get('access-control-allow-origin'), origin === allowed ? allowed : null);
    assert.match(response.headers.get('vary') ?? '', /Origin/i);
    await response.text();
  }
  const health = await fetch(base + '/healthz', { headers: { Origin: allowed } });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(await health.json(), { status: 'ok' });
  const healthWithQuery = await fetch(base + '/healthz?utm_source=chatgpt.com');
  assert.equal(healthWithQuery.status, 200);
  assert.deepEqual(await healthWithQuery.json(), { status: 'ok' });
  const rejected = await fetch(base + path, { method: 'POST', headers: { Origin: allowed } });
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get('access-control-allow-origin'), allowed);
  await rejected.text();
});

test('HTTP API caps concurrent work and recovers capacity', async (t) => {
  let calls = 0, clock=0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const server = createSepoliaHttpServer({
    apiKey: 'test-key',
    now: () => ++clock * 1000,
    fetchUpstream: async () => { calls++; await gate; return Response.json({}); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { release(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const path = i => '/api/sepolia/addresses/0x' + i.toString(16).padStart(40,'0');
  const pending = Array.from({length: 10}, (_,i) => fetch(base + path(i)));
  try {
    for (let i=0; calls<10 && i<200; i++) await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(calls>=10);
    const busy = await fetch(base + path(10));
    assert.equal(busy.status,503);
    assert.equal(busy.headers.get('retry-after'),'2');
    assert.equal((await fetch(base+'/healthz')).status,200);
  } finally { release(); }
  const responses = await Promise.all(pending);
  assert.ok(responses.every(r=>r.status===200));
  assert.equal((await fetch(base+path(10))).status,200);
});

test('bounded JSON rejects oversized and invalid UTF-8 responses', async () => {
  const { readBoundedJson } = await import('../server/bounded-json.mjs');
  assert.deepEqual(await readBoundedJson(Response.json({symbol:'Ω∞ 臭企鹅'})),{symbol:'Ω∞ 臭企鹅'});
  await assert.rejects(readBoundedJson(new Response('12345'),4),/too large/);
  await assert.rejects(readBoundedJson(new Response(new Uint8Array([255]))));
  await assert.rejects(readBoundedJson(new Response('{')));
});

test('client rate guard isolates clients and expires bounded state', async () => {
  const { createClientRateGuard } = await import('../server/client-rate-guard.mjs');
  let time = 0;
  const allow = createClientRateGuard({now:()=>time,limit:2,windowMs:100,maxClients:2});
  assert.equal(allow('a'),true);
  assert.equal(allow('a'),true);
  assert.equal(allow('a'),false);
  assert.equal(allow('b'),true);
  assert.equal(allow('c'),false);
  assert.equal(allow(undefined),false);
  time = 100;
  assert.equal(allow('c'),true);
  assert.equal(allow('a'),true);
});

test('HTTP client guard ignores spoofed forwarding headers with socket identity', async (t) => {
  const server = createSepoliaHttpServer({ apiKey: '', clientIdentity: req => req.socket.remoteAddress });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const path = '/api/sepolia/transactions/invalid';
  for (let i = 0; i < 30; i++) {
    const response = await fetch(base + path);
    assert.notEqual(response.status, 429);
    await response.text();
  }
  const blocked = await fetch(base + path, {headers: {'x-forwarded-for':'192.0.2.1','x-real-ip':'192.0.2.2','cf-connecting-ip':'192.0.2.3'}});
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '10');
  await blocked.text();
  const health = await fetch(base + '/healthz');
  assert.equal(health.status, 200);
  await health.text();
});


test('oversized request targets are rejected before upstream work', async t => {
  let calls = 0;
  const server = createSepoliaHttpServer({ apiKey: 'test-key', fetchUpstream: async () => { calls++; return Response.json({}); }, mainnet: { enabled: true, apiKey: 'test-key', fetchUpstream: async () => { calls++; return Response.json({}); } } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const network of ['sepolia', 'mainnet']) {
    const path = '/api/' + network + '/addresses/0x' + 'a'.repeat(40) + '?q=';
    const r = await fetch(base + path + 'x'.repeat(4097 - path.length));
    assert.equal(r.status, 414);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    await r.text();
  }
  assert.equal(calls, 0);
  const health = await fetch(base + '/healthz');
  assert.equal(health.status, 200);
  await health.text();
});
