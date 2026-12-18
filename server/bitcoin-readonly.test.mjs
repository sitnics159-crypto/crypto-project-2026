import test from 'node:test';
import assert from 'node:assert/strict';
import {readBitcoinAddress, renderBitcoinReadonly} from './bitcoin-readonly.mjs';
const address = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
const options = {address, googleEnabled:true, financeOwnerEmail:'owner@example.test', user:{email:'owner@example.test',emailVerified:true}};
const mock = async url => ({
  ok:true,
  text:async()=> '100',
  json:async()=> url.endsWith('/txs') ? [{txid:'a'.repeat(64),status:{confirmed:true,block_height:99}}] :
    {address,chain_stats:{funded_txo_sum:1000,spent_txo_sum:200},mempool_stats:{funded_txo_sum:0,spent_txo_sum:100}}
});
test('exact satoshi balances and confirmations', async()=>{
  assert.deepEqual(await readBitcoinAddress(address,mock),{confirmed:800,pending:-100,transactions:[{txid:'a'.repeat(64),confirmations:2}]});
});
test('invalid address and unauthorized users never call upstream',async()=>{
  const noFetch=()=>assert.fail('Unexpected fetch');
  await assert.rejects(readBitcoinAddress('invalid',noFetch));
  assert.equal(await renderBitcoinReadonly('<main></main>',{...options,user:null},noFetch),'<main></main>');
});
test('owner sees public address balance, not exchange balance',async()=>{
  const html=await renderBitcoinReadonly('<main></main>',options,mock);
  assert.match(html,/0\.00000800 BTC/);
  assert.match(html,/Не баланс аккаунта Bybit/);
  assert.match(html,/<button type="button" id="load-bitcoin">Проверить баланс BTC<\/button>/);
  assert.match(html,/История транзакций Bitcoin/);
  assert.match(html,/подтверждений: 2/);
});
test('upstream failure does not report zero',async()=>{
  const html=await renderBitcoinReadonly('<main></main>',options,async()=>({ok:false}));
  assert.match(html,/временно недоступны/);
  assert.doesNotMatch(html,/0\.00000000/);
});

test('empty history is explicit',async()=>{
 const html=await renderBitcoinReadonly('<main></main>',options,async url=>url.endsWith('/txs')?{ok:true,json:async()=>[]}:mock(url));
 assert.match(html,/Нет транзакций в полученной истории/);
});
