import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LAUNCH_CATALOG,LAUNCH_PAYMENTS_ENABLED} from '../commercial/launch-catalog.mjs';
const html=readFileSync(new URL('../pricing.html',import.meta.url),'utf8');
const main=readFileSync(new URL('../mainnet.html',import.meta.url),'utf8');
test('public proposed prices match launch catalog',()=>{
 const names={free:'Free',basic:'Basic',pro:'Professional',business:'Business',enterprise:'Enterprise'};
 for(const [id,plan] of Object.entries(LAUNCH_CATALOG)){
  assert.ok(html.includes(names[id]+' — '+(id==='enterprise'?'от ':'')+'$'+((plan.priceCents??plan.minimumCents)/100)+'</h2>')||
    html.includes(names[id]+' — '+(id==='enterprise'?'от ':'')+'$'+((plan.priceCents??plan.minimumCents)/100)+' / месяц'));
  assert.equal(plan.checkout,false);
 }
 assert.equal(LAUNCH_PAYMENTS_ENABLED,false);
 assert.match(html,/Реальная оплата и платные функции пока не активированы/);
 // The pricing page may provide a local inquiry form without activating checkout.
 assert.doesNotMatch(html,/<form\b|checkout\.stripe\.com/i);
 assert.match(html,/<button\b[^>]*id="pilot-prepare"[^>]*>/);
 assert.match(html,/<script\b[^>]*src="\.\/pricing-inquiry\.mjs"[^>]*><\/script>/);
 assert.match(html,/Автоматическая оплата недоступна/);
});
test('working network links to pricing and same-origin hosted account entry',()=>{
 assert.ok(main.includes('href="./pricing.html"'));
 for(const page of [main,html])assert.ok(page.includes('href="https://crypto-project-2026.onrender.com/account"'));
});
