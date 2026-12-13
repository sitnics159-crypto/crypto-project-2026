import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PLANS,hasAccess,PAYMENTS_ENABLED,PRICING_APPROVED} from './plans.mjs';
test('draft price placeholders remain unapproved and payments stay disabled',()=>{
 assert.deepEqual(Object.values(PLANS).map(p=>p.priceCents),[0,999,4900]);
 assert.equal(PRICING_APPROVED,false);
 assert.equal(PAYMENTS_ENABLED,false);
});
test('access matrix',()=>{
 for(const [plan,expected] of Object.entries({free:[false,false,false],pro:[true,true,false],business:[true,true,true]})){
 assert.deepEqual(['advancedAnalytics','professionalPdf','corporateReports'].map(f=>hasAccess(plan,f)),expected);
 }
});
test('unknown and inherited keys denied',()=>{
 for(const p of ['unknown','__proto__','constructor',null,{}]) assert.equal(hasAccess(p,'advancedAnalytics'),false);
 for(const f of ['unknown','__proto__','constructor','priceCents',null,{}]) assert.equal(hasAccess('business',f),false);
});
