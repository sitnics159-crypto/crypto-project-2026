import test from 'node:test';
import assert from 'node:assert/strict';
import {createSepoliaHttpServer} from './sepolia-http.mjs';
async function withServer(cmcFetch, fn) {
  const server=createSepoliaHttpServer({cmcFetch});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try { await fn('http://127.0.0.1:'+server.address().port); }
  finally { await new Promise(resolve=>server.close(resolve)); }
}
test('CMC route coalesces requests and caches response',async()=>{
  let calls=0;
  await withServer(async()=>{calls++;return {source:'CoinMarketCap',quotes:[{symbol:'BTC',price:48000}]};},async base=>{
    const url=base+'/api/market/coinmarketcap';
    const responses=await Promise.all([fetch(url),fetch(url)]);
    for(const response of responses){assert.equal(response.status,200);assert.equal((await response.json()).source,'CoinMarketCap');}
    assert.equal((await fetch(url)).status,200);
    assert.equal(calls,1);
    assert.equal((await fetch(url,{method:'POST'})).status,405);
    assert.equal((await fetch(base+'/healthz')).status,200);
  });
});
test('CMC route hides upstream errors and backs off',async()=>{
  let calls=0;
  await withServer(async()=>{calls++;throw new Error('private detail');},async base=>{
    for(let i=0;i<2;i++){
      const response=await fetch(base+'/api/market/coinmarketcap');
      assert.equal(response.status,503);
      assert.ok(!(await response.text()).includes('private detail'));
    }
    assert.equal(calls,1);
  });
});
