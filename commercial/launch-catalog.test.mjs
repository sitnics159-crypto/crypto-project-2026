import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {LAUNCH_CATALOG,LAUNCH_PAYMENTS_ENABLED} from './launch-catalog.mjs';
test('approved launch prices and quote-only enterprise',()=>{
 assert.deepEqual(Object.keys(LAUNCH_CATALOG),['free','basic','pro','business','enterprise']);
 assert.deepEqual(Object.values(LAUNCH_CATALOG).map(p=>p.priceCents),[0,900,2900,9900,null]);
 assert.equal(LAUNCH_CATALOG.enterprise.minimumCents,29900);
 assert.equal(LAUNCH_PAYMENTS_ENABLED,false);
 for(const p of Object.values(LAUNCH_CATALOG)) {assert.equal(p.checkout,false);assert.ok(Object.isFrozen(p));}
});

test('public monthly prices match the launch catalog',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const pricing=html.match(/<section\b[^>]*\bid="commercial-preview"[^>]*>([\s\S]*?)<\/section>/)?.[1];
 assert.ok(pricing,'The public pricing section must exist');
 const entries=[...pricing.matchAll(/<dt>\s*([^<]+?)\s*<\/dt>\s*<dd>\s*([^<]+?)\s*<\/dd>/g)]
  .map(([,name,price])=>[name,price]);
 const labels={free:'Free',basic:'Basic',pro:'Professional',business:'Business',enterprise:'Enterprise'};
 const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
 const expected=Object.entries(LAUNCH_CATALOG).map(([id,plan])=>{
  const quoted=plan.priceCents===null;
  return [labels[id],usd.format((quoted?plan.minimumCents:plan.priceCents)/100)+(quoted?'+':'')];
 });
 assert.deepEqual(entries,expected);
});
