import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareReportRequest } from '../pricing-inquiry.mjs';
import { createPilotInquiry } from './pilot-order-intake.mjs';
const hash=i=>'0x'+i.toString(16).padStart(64,'0');
test('builds email draft to fixed project address, no payment obligation',()=>{
 const out=prepareReportRequest(hash(1)+'\n'+hash(2));
 assert.deepEqual(out.hashes,createPilotInquiry(out.hashes).hashes);
 const url=new URL(out.href);
 assert.equal(url.protocol,'mailto:');assert.equal(url.pathname,'sitnics159@gmail.com');
 assert.match(url.searchParams.get('body'),/USD 49/);
 assert.match(url.searchParams.get('body'),/not an order or payment instruction/);
 assert.ok(url.searchParams.get('body').includes(hash(2)));
 assert.equal(url.searchParams.has('bcc'),false);assert.equal(url.searchParams.has('cc'),false);
});
test('rejects malformed, duplicate, overlong and secret-looking input without echo',()=>{
 for(const value of ['', 'private seed words', '0x'+'1'.repeat(63),hash(1)+'\n'+hash(1),hash(1)+'?bcc=other@example.test',Array.from({length:21},(_,i)=>hash(i)).join('\n'),' '.repeat(1501)])assert.throws(()=>prepareReportRequest(value));
});
test('normalizes case, accepts twenty valid hashes and preserves order',()=>{
 const h=Array.from({length:20},(_,i)=>hash(i+10));const input=h.map(x=>'0x'+x.slice(2).toUpperCase()).join('\n');
 const out=prepareReportRequest(input);assert.deepEqual(out.hashes,h);
 assert.equal(out.hashes.length,20);
});
