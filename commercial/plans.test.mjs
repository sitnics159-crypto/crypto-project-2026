import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PLANS,hasAccess,PAYMENTS_ENABLED} from './plans.mjs';
test('approved prices and disabled payments',()=>{
 assert.deepEqual(Object.values(PLANS).map(p=>p.priceCents),[0,999,4900]);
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
