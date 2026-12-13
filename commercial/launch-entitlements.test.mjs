import {test} from 'node:test';
import assert from 'node:assert/strict';
import {launchAllows} from './launch-entitlements.mjs';
const record={catalogVersion:'launch-v1',status:'active',startsAtMs:100,endsAtMs:200};
test('launch access matrix',()=>{
 for(const [plan,expected] of Object.entries({free:[false,false,false],basic:[true,false,false],pro:[true,true,false],business:[true,true,true],enterprise:[true,true,true]})){
 assert.deepEqual(['advancedAnalytics','professionalPdf','corporateReports'].map(f=>launchAllows({...record,plan},f,150)),expected);
 }
});
test('deny legacy, expired, pending and unknown records',()=>{
 const s={...record,plan:'business'};
 for(const x of [null,{...s,catalogVersion:undefined},{...s,status:'pending'},{...s,plan:'__proto__'},{...s,endsAtMs:150}]) assert.equal(launchAllows(x,'corporateReports',150),false);
 assert.equal(launchAllows(s,'constructor',150),false);
 assert.equal(launchAllows(s,'corporateReports',99),false);
});
