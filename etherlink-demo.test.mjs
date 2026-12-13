import {test} from 'node:test';
import assert from 'node:assert/strict';
import {describe,EXAMPLE} from './etherlink-demo.mjs';
const base={testnet:true,network:'Etherlink Shadownet',hash:EXAMPLE};
test('display distinguishes missing from success',()=>{const fields=describe({...base,status:'not_found'});assert.equal(fields.length,3);assert.equal(fields[2][1],'Не найдено')});
test('display preserves exact values and qualified finality',()=>{const fields=new Map(describe({...base,status:'included_failed',declaredValue:'1.000000000000000001',fee:null,to:null}));assert.equal(fields.get('Заявленная сумма (не подтверждённое поступление)'),'1.000000000000000001 XTZ (тестовые)');assert.equal(fields.get('Комиссия (gasUsed × effectiveGasPrice)'),'Недоступно');assert.equal(fields.get('Окончательность L1'),'Не проверена')});
test('reject non-testnet or wrong network',()=>{assert.throws(()=>describe({...base,testnet:false}));assert.throws(()=>describe({...base,network:'Mainnet'}))});
test('balance remains a testnet latest observation',()=>{assert.equal(new Map(describe({...base,address:'0x'+'a'.repeat(40),balance:'0.1'})).get('Баланс (latest)'),'0.1 XTZ (тестовые)')});
