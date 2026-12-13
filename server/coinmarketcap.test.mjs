import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchCmcQuotes } from './coinmarketcap.mjs';

const fixture = () => ({
  status: { error_code: 0 },
  data: Object.fromEntries(['BTC','ETH'].map((symbol,i) => [symbol, {
    quote: { USD: {price: i ? 1500 : 48000, last_updated: '2026-12-07T00:00:00Z'} }
  }]))
});
test('normalizes quotes and sends key only in header', async () => {
  const result = await fetchCmcQuotes({apiKey:'test-only',fetchImpl:async (url,opts)=>{
    assert.equal(opts.headers['X-CMC_PRO_API_KEY'],'test-only');
    assert.ok(!url.includes('test-only'));
    return new Response(JSON.stringify(fixture()),{status:200});
  }});
  assert.equal(result.source,'CoinMarketCap');
  assert.equal(result.httpStatus,200);
  assert.deepEqual(result.quotes.map(q=>q.price),[48000,1500]);
  assert.ok(!JSON.stringify(result).includes('test-only'));
});
test('missing key prevents network access',async()=>{
  await assert.rejects(fetchCmcQuotes({apiKey:'',fetchImpl:()=>assert.fail('unexpected request')}),/not configured/);
});
for(const status of [401,403,429,500]) test('handles HTTP '+status,async()=>{
  await assert.rejects(fetchCmcQuotes({apiKey:'test-only',fetchImpl:async()=>new Response(null,{status})}),new RegExp('HTTP '+status));
});
test('rejects invalid quote',async()=>{
  const body=fixture(); body.data.BTC.quote.USD.price=-1;
  await assert.rejects(fetchCmcQuotes({apiKey:'test-only',fetchImpl:async()=>new Response(JSON.stringify(body))}),/Invalid CoinMarketCap quote/);
});
test('rejects API-level error',async()=>{
  await assert.rejects(fetchCmcQuotes({apiKey:'test-only',fetchImpl:async()=>new Response(JSON.stringify({status:{error_code:1001}}))}),/API error/);
});
