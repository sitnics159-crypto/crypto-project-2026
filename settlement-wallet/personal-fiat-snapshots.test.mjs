import test from 'node:test';
import assert from 'node:assert/strict';
import { readPersonalFiatSnapshots } from './personal-fiat-snapshots.mjs';
const now=Date.parse('2026-01-02T12:00:00.000Z');
const paypal={provider:'paypal',currency:'USD',balanceMinor:'0',observedAt:'2026-01-02T11:00:00.000Z',source:'account_screen'};
test('no input is unknown, not zero',()=>{
  assert.deepEqual(readPersonalFiatSnapshots(undefined,now).map(x=>x.balanceMinor),[null,null]);
});
test('zero is allowed only as an explicit owner-reported observation',()=>{
  const [p,m]=readPersonalFiatSnapshots(JSON.stringify([paypal]),now);
  assert.equal(p.balanceMinor,'0');assert.equal(p.status,'owner_reported');assert.equal(p.stale,false);
  assert.equal(m.balanceMinor,null);
  assert.ok([p,m].every(x=>!x.providerVerified&&!x.contributesToBalance&&!x.contributesToRevenue));
});
test('stale observations retain their timestamp and are never current balance',()=>{
  const [p]=readPersonalFiatSnapshots(JSON.stringify([{...paypal,observedAt:'2026-01-01T00:00:00.000Z'}]),now);
  assert.equal(p.stale,true);assert.equal(p.contributesToBalance,false);
});
test('malformed, future, duplicate, foreign-currency, unsafe data fail closed',()=>{
  for(const row of [{...paypal,currency:'MDL'},{...paypal,balanceMinor:'-1'},{...paypal,balanceMinor:'1.20'},{...paypal,balanceMinor:'<script>'},{...paypal,observedAt:'2026-01-03T00:00:00.000Z'},{...paypal,observedAt:'2026-02-30T00:00:00.000Z'},{...paypal,source:'sandbox'},{...paypal,card:'secret'}]){
    assert.ok(readPersonalFiatSnapshots(JSON.stringify([row]),now).every(x=>x.balanceMinor===null));
  }
  assert.ok(readPersonalFiatSnapshots(JSON.stringify([paypal,paypal]),now).every(x=>x.balanceMinor===null));
});
test('PayPal and maib remain independent, no double counting or ledger credit',()=>{
  const rows=readPersonalFiatSnapshots(JSON.stringify([paypal,{...paypal,provider:'maib',balanceMinor:'4950',source:'statement'}]),now);
  assert.deepEqual(rows.map(x=>x.balanceMinor),['0','4950']);assert.ok(rows.every(x=>!x.contributesToBalance&&!x.contributesToRevenue));
});
