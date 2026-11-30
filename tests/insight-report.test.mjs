import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeTransfers, createReportSnapshot } from '../insight-report.mjs';
const a = '0x' + 'a'.repeat(40), b = '0x' + 'b'.repeat(40);
const row = (from,to) => ({from:{hash:from},to:{hash:to}});
test('counts loaded records by direction including self and unknown', () => {
  assert.deepEqual(summarizeTransfers(a,[row(b,a),row(a,b),row(a,a),row(b,b),null]),{loaded:5,incoming:1,outgoing:1,self:1,unknown:2});
});
test('distinguishes missing history from empty history', () => {
  assert.equal(summarizeTransfers(a,null),null);
  assert.deepEqual(summarizeTransfers(a,[]),{loaded:0,incoming:0,outgoing:0,self:0,unknown:0});
  assert.throws(()=>summarizeTransfers('bad',[]),TypeError);
});

const snapshotInput = {address:a, transfers:[row(b,a)], filter:'incoming', hasMore:true, loading:false, error:'', generatedAt:'2026-11-27T16:00:00Z'};
test('snapshot preserves filter and pagination scope', () => {
  const report = createReportSnapshot(snapshotInput);
  assert.equal(report.network,'Ethereum Sepolia');
  assert.equal(report.source,'Blockscout');
  assert.equal(report.filter,'incoming');
  assert.equal(report.hasMore,true);
  assert.equal(report.scope,'loaded-token-transfer-records');
  assert.equal(report.generatedAt,'2026-11-27T16:00:00.000Z');
  assert.equal(report.summary.incoming,1);
});
test('snapshot refuses unavailable or unfinished data', () => {
  for (const patch of [{loading:true},{error:'unavailable'},{transfers:null}]) assert.equal(createReportSnapshot({...snapshotInput,...patch}),null);
  for (const patch of [{filter:'bad'},{hasMore:null},{generatedAt:'bad'},{address:'bad'}]) assert.throws(()=>createReportSnapshot({...snapshotInput,...patch}),TypeError);
  assert.equal(createReportSnapshot({...snapshotInput,transfers:[],hasMore:false}).summary.loaded,0);
});

import { reportLines, renderReport } from '../insight-report-view.mjs';
test('printable report states scope, network and pagination', () => {
  const report = createReportSnapshot(snapshotInput);
  const lines = reportLines(report);
  assert.ok(lines.includes('Фильтр: Входящие'));
  assert.ok(lines.includes('Есть дополнительные страницы.'));
  assert.ok(lines.some(line => line.includes('не всей истории')));
  assert.ok(lines.some(line => line.includes('тестовая сеть')));
  assert.throws(() => reportLines(null), TypeError);
});
test('Insight Report supports English and locale-aware UTC timestamps', () => {
  const report = createReportSnapshot(snapshotInput);
  const english = reportLines(report, 'en');
  const russian = reportLines(report, 'ru');
  assert.ok(english.includes('Filter: Incoming'));
  assert.ok(english.includes('Source: Blockscout'));
  assert.ok(english.some(line => line.startsWith('Generated at (UTC): ')));
  assert.ok(russian.some(line => line.startsWith('Дата формирования (UTC): ')));
  assert.ok(english.some(line => line.includes('test network')));
  assert.ok(english.some(line => line.includes('not the full address history')));
  assert.notEqual(english[4], russian[4]);
  const large = {...report, summary:{...report.summary,loaded:12345,incoming:1234,unknown:11111}};
  assert.ok(reportLines(large,'en').includes('Records loaded: '+new Intl.NumberFormat('en-US').format(12345)));
  assert.ok(reportLines(large,'ru').includes('Загружено записей: '+new Intl.NumberFormat('ru-RU').format(12345)));
});
test('Insight Report rejects malformed summary, address, date, and locale', () => {
  const report = createReportSnapshot(snapshotInput);
  assert.throws(() => reportLines({...report, address:'bad'}), TypeError);
  assert.throws(() => reportLines({...report, generatedAt:'bad'}), TypeError);
  assert.throws(() => reportLines({...report, hasMore:null}), TypeError);
  assert.throws(() => reportLines({...report, summary:{...report.summary, incoming:-1}}), TypeError);
  assert.throws(() => reportLines(report, 'fr'), TypeError);
});
test('render replaces previous content using text nodes only', () => {
  const report = createReportSnapshot(snapshotInput);
  const container = {ownerDocument:{createElement:tag=>({tag,textContent:''})},replaceChildren(...nodes){this.nodes=nodes;}};
  renderReport(container,report,'en');
  assert.equal(container.nodes[0].tag,'h2');
  assert.ok(container.nodes.some(node=>node.textContent==='Address: '+report.address));
  assert.ok(container.nodes.every(node=>['h2','p'].includes(node.tag)));
  renderReport(container,createReportSnapshot({...snapshotInput,hasMore:false}));
  assert.ok(container.nodes.some(node=>node.textContent==='Источник не указал следующую страницу.'));
  assert.throws(() => renderReport(container,{...report,address:'<img src=x onerror=alert(1)>'}),TypeError);
});

test('rejects inconsistent report totals', () => {
  const report = createReportSnapshot(snapshotInput);
  for (const loaded of [0,2]) assert.throws(() => reportLines({...report,summary:{...report.summary,loaded}}), /Inconsistent report summary/);
});

import { directionPercentages } from '../insight-report.mjs';
test('direction percentages use all loaded records as denominator', () => {
  assert.deepEqual(directionPercentages({loaded:4,incoming:2,outgoing:1,self:0,unknown:1}),{incoming:50,outgoing:25,self:0,unknown:25});
  assert.deepEqual(directionPercentages({loaded:0,incoming:0,outgoing:0,self:0,unknown:0}),{incoming:null,outgoing:null,self:null,unknown:null});
  assert.throws(()=>directionPercentages({loaded:1,incoming:2,outgoing:0,self:0,unknown:0}),TypeError);
});

test('report displays localized shares and empty history', () => {
  const report = createReportSnapshot(snapshotInput);
  assert.ok(reportLines(report,'en').includes('Share — Incoming: 100%'));
  assert.ok(reportLines(report,'ru').includes('Доля — Входящие: '+new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:2}).format(1)));
  assert.ok(reportLines(createReportSnapshot({...snapshotInput,transfers:[]}),'en').includes('Share — Incoming: No data'));
});

import { compareAddressReports } from '../insight-report.mjs';
test('comparison preserves scope and rejects duplicate or filtered addresses', () => {
  const first = createReportSnapshot({...snapshotInput,filter:'all'});
  const second = createReportSnapshot({...snapshotInput,address:b,filter:'all',transfers:[],hasMore:false});
  const rows = compareAddressReports([first,second]);
  assert.equal(rows[0].shares.incoming,100);
  assert.equal(rows[0].hasMore,true);
  assert.equal(rows[1].shares.incoming,null);
  assert.throws(()=>compareAddressReports([first,first]),TypeError);
  assert.throws(()=>compareAddressReports([first,{...second,filter:'incoming'}]),TypeError);
});

import { comparisonTable } from '../insight-report-view.mjs';
test('comparison table localizes shares and preserves pagination',()=>{
 const first=createReportSnapshot({...snapshotInput,filter:'all'});
 const second=createReportSnapshot({...snapshotInput,address:b,filter:'all',transfers:[],hasMore:false});
 const en=comparisonTable([first,second],'en'),ru=comparisonTable([first,second],'ru');
 assert.equal(en.rows[0][3],'100%');
 assert.equal(en.rows[1][3],'No data');
 assert.equal(ru.rows[1][3],'Нет данных');
 assert.equal(en.rows[0].length,en.headers.length);
 assert.ok(en.notes.some(s=>s.includes('not the full address history')));
 assert.throws(()=>comparisonTable([first,second],'fr'),TypeError);
});

import { readFileSync } from 'node:fs';
test('inline report code matches tested modules',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const expected=read('insight-report.mjs').replace(/^export /gm,'')+'\n'+read('insight-report-view.mjs').replace(/^import .*;\n/m,'').replace(/^export /gm,'').replace(/const translations =/,'const reportTranslations =').replace(/\btranslations\b/g,'reportTranslations').replace(/locale = 'ru'/g,"locale = document.documentElement.lang || 'ru'");
 const html=read('index.html');
 assert.equal(html.slice(html.indexOf('const validAddress = value =>'),html.indexOf('function clearInsightReport()')),expected+'\n');
});
