import test from 'node:test';
import assert from 'node:assert/strict';
import { renderClientIdentity, createSepoliaHttpServer } from '../server/sepolia-http.mjs';
const identity = (...values) => renderClientIdentity({headersDistinct:{'cf-connecting-ip':values}});
test('valid IP and canonical IPv6', () => {
  assert.equal(identity('192.0.2.1'),'192.0.2.1');
  assert.equal(identity('2001:0db8::1'),identity('2001:db8::1'));
});
test('reject missing, duplicate, malformed and forwarded-only headers', () => {
  for (const values of [[],['bad'],['192.0.2.1, 192.0.2.2'],['192.0.2.1','192.0.2.1']]) assert.equal(identity(...values),null);
  assert.equal(renderClientIdentity({headersDistinct:{'x-forwarded-for':['192.0.2.1']}}),null);
});
test('HTTP guard rejects missing identity while health remains available', async () => {
  const server = createSepoliaHttpServer({clientIdentity:renderClientIdentity});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  try {
    const url = 'http://127.0.0.1:'+server.address().port;
    assert.equal((await fetch(url+'/healthz')).status,200);
    const response = await fetch(url+'/api/sepolia/addresses/0x000000000000000000000000000000000000dead');
    assert.equal(response.status,429);
    assert.equal(response.headers.get('retry-after'),'10');
    await response.text();
  } finally { server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); }
});
