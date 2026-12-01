import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';

test('standalone proxy probe requires authorization and masks addresses', { timeout: 15000 }, async t => {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const secret = randomBytes(32).toString('hex');
  const child = spawn(process.execPath, ['scripts/proxy-identity-probe.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PROXY_PROBE_SECRET: secret },
    stdio: 'ignore'
  });
  t.after(() => { child.kill(); });
  const url = 'http://127.0.0.1:' + port + '/probe';
  let response;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Probe exited');
    try { response = await fetch(url); break; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  assert.equal(response?.status, 404);
  await response.text();
  const headers = { authorization: 'Bearer ' + secret, 'cf-connecting-ip': '192.0.2.1' };
  const first = await fetch(url, { headers });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const raw = await first.text();
  assert.ok(!raw.includes('192.0.2.1'));
  const data = JSON.parse(raw);
  assert.match(data.cloudflare, /^[a-f0-9]{64}$/);
  const second = await fetch(url, { headers });
  assert.equal((await second.json()).cloudflare, data.cloudflare);
  const wrong = await fetch(url, { headers: { authorization: 'Bearer wrong' } });
  assert.equal(wrong.status, 404);
  await wrong.text();
});
