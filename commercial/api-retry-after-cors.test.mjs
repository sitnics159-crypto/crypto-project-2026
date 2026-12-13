import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSepoliaHttpServer } from '../server/sepolia-http.mjs';

test('trusted Pages origin can read Retry-After on rate-limited API responses', async () => {
  const server = createSepoliaHttpServer({ clientIdentity: () => null });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const network of ['sepolia', 'mainnet']) {
      const url = base + '/api/' + network + '/addresses/0x' + '1'.repeat(40);
      const allowed = await fetch(url, { headers: { Origin: 'https://sitnics159-crypto.github.io' } });
      assert.equal(allowed.status, 429);
      assert.equal(allowed.headers.get('retry-after'), '10');
      assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://sitnics159-crypto.github.io');
      assert.equal(allowed.headers.get('access-control-expose-headers'), 'Retry-After');
      await allowed.text();
      const denied = await fetch(url, { headers: { Origin: 'https://untrusted.example' } });
      assert.equal(denied.status, 429);
      assert.equal(denied.headers.get('access-control-allow-origin'), null);
      assert.equal(denied.headers.get('access-control-expose-headers'), null);
      await denied.text();
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
