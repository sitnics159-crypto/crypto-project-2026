import test from 'node:test';
import assert from 'node:assert/strict';
import {btcDiagnostic,readBtcDiagnostic,saveBtcDiagnostic} from './personal-proof-ui.mjs';
test('retains only fixed stage and outcome',()=>{const m=new Map();const storage={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};saveBtcDiagnostic(storage,'запрос сессии BIP-122','timeout');assert.deepEqual(readBtcDiagnostic(storage),{stage:'запрос сессии BIP-122',outcome:'timeout'});saveBtcDiagnostic(storage,'wc:secret','failed');assert.equal(readBtcDiagnostic(storage).outcome,'timeout');assert.equal(btcDiagnostic('инициализация','secret'),null);assert.equal(readBtcDiagnostic(null),null);});
