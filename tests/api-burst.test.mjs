import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSepoliaHttpServer } from '../server/sepolia-http.mjs';

for (const count of [50, 100]) {
  test('isolated burst of ' + count + ' requests', { timeout: 20000 }, async t => {
    let clock = 0, started = 0, active = 0, peak = 0;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const server = createSepoliaHttpServer({
      apiKey: 'test-key',
      now: () => ++clock * 1000,
      fetchUpstream: async () => {
        started++; active++; peak = Math.max(peak, active);
        try { await gate; return Response.json({}); }
        finally { active--; }
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { release(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const base = 'http://127.0.0.1:' + server.address().port;
    let seq=0;
    const request = async () => {
      const path = '/api/sepolia/addresses/0x' + (++seq).toString(16).padStart(40,'0');
      const r = await fetch(base + path, {signal: AbortSignal.timeout(12000)});
      await r.text();
      return {status:r.status, retry:r.headers.get('retry-after')};
    };
    const held = Array.from({length:10}, request);
    try {
      for (let i=0; started<10 && i<200; i++) await new Promise(r=>setTimeout(r,10));
      assert.equal(started,10);
      const rejected = await Promise.all(Array.from({length:count-10}, request));
      assert.ok(rejected.every(r=>r.status===503 && r.retry==='2'));
      const health = await fetch(base+'/healthz');
      assert.equal(health.status,200);
      await health.text();
      assert.equal(peak,10);
    } finally { release(); await Promise.allSettled(held); }
    assert.ok((await Promise.all(held)).every(r=>r.status===200));
    assert.equal((await request()).status,200);
  });
}
