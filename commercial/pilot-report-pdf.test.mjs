import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPilotReport } from './mainnet-pilot-report.mjs';
import { renderPilotPdf, validateReport, weiToEth } from './pilot-report-pdf.mjs';

const time='2026-12-17T08:00:00.000Z';
const hash=i=>'0x'+i.toString(16).padStart(64,'0');
const fixtureRow=i=>({hash:hash(i),result:'observed',status:'success',block:123,timestamp:time,from:'0x'+'1'.repeat(40),to:'0x'+'2'.repeat(40),declaredValueWei:'1000000000000000001',actualFeeWei:'0'});
const report=rows=>({reportVersion:'pilot-v1',network:'Ethereum Mainnet',sourceUrlPrefix:'https://crypto-project-2026.onrender.com/api/mainnet/transactions/',explorerUrlPrefix:'https://eth.blockscout.com/tx/',startedAt:time,completedAt:time,requested:rows.length,observed:rows.filter(r=>r.result==='observed').length,complete:rows.every(r=>r.result==='observed'),transactions:rows});
test('converts exact wei without floating point or treating missing as zero',()=>{
  assert.equal(weiToEth('1000000000000000001'),'1.000000000000000001');
  assert.equal(weiToEth('0'),'0');assert.equal(weiToEth(null),'Unavailable');
  assert.equal(weiToEth('9'.repeat(78)),'9'.repeat(60)+'.'+'9'.repeat(18));
  assert.throws(()=>weiToEth(1));
});
test('rejects injected destinations, invalid values, duplicates, and dishonest counts',()=>{
  const row=fixtureRow(1), base=report([row]);
  for(const invalid of [{...base,sourceUrlPrefix:'https://example.invalid/'},{...base,requested:2},{...base,startedAt:'bad'},report([row,row]),report([{...row,from:'<script>'}]),report([{...row,block:null}]),report([{...row,declaredValueWei:1}]),report([{...row,result:'not_attempted',reason:'arbitrary'}])])assert.throws(()=>validateReport(invalid));
});
test('renders one-page fixture, partial coverage, exact amounts and explicit warnings',()=>{
  const pdf=renderPilotPdf(report([fixtureRow(1),{hash:hash(2),result:'not_found'}]),{fixture:true}).toString('ascii');
  for(const value of ['%PDF-1.4','/Count 1','SYNTHETIC DEMONSTRATION','PARTIAL COVERAGE','1.000000000000000001','1000000000000000001','Not found','Page 1 / 1'])assert.ok(pdf.includes(value),value);
  assert.ok(!pdf.includes('/Subtype /Link'));
});
test('non-demo PDF includes only fixed explorer links and a draft warning',()=>{
  const pdf=renderPilotPdf(report([fixtureRow(1)])).toString('ascii');
  assert.ok(pdf.includes('DRAFT - INDEPENDENT SOURCE REVIEW REQUIRED'));
  assert.ok(pdf.includes('/URI (https://eth.blockscout.com/tx/'+hash(1)+')'));
  assert.ok(!pdf.includes('SYNTHETIC DEMONSTRATION'));
});
test('20 records paginate and all PDF cross-reference offsets point to actual objects',()=>{
  const pdf=renderPilotPdf(report(Array.from({length:20},(_,i)=>fixtureRow(i+1))),{fixture:true}).toString('ascii');
  assert.ok(pdf.includes('/Count 10'));assert.ok(pdf.includes('Page 10 / 10'));
  const xref=Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.equal(pdf.slice(xref,xref+4),'xref');
  const lines=pdf.slice(xref).split('\n'), n=Number(lines[1].split(' ')[1]);
  for(let i=1;i<n;i++)assert.equal(pdf.slice(Number(lines[2+i].slice(0,10))).split('\n')[0],i+' 0 obj');
});

test('accepts the existing pilot report builder output without network access',async()=>{
  const input=await buildPilotReport([hash(1),hash(2)],{read:async h=>h===hash(1)?fixtureRow(1):{hash:h,result:'rate_limited'},pause:async()=>{},now:()=>new Date(time)});
  const pdf=renderPilotPdf(input,{fixture:true}).toString('ascii');
  assert.ok(pdf.includes('PARTIAL COVERAGE'));assert.ok(pdf.includes('Rate limited'));
});
