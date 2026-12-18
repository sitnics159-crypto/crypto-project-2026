import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBybitBtcAddress, renderBybitBtcPreview} from './bybit-btc-preview.mjs';
const address = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
const owner = {email:'owner@example.test', emailVerified:true};
const options = {googleEnabled:true,financeOwnerEmail:owner.email,user:owner,address};
const html = '<main>Existing wallets</main>';
test('accepts valid P2PKH Bitcoin mainnet checksum only',()=>{
  assert.equal(parseBybitBtcAddress(address),address);
  for (const invalid of [null,'',' '+address,address+' ',address.slice(0,-1)+'U','mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn','0xabc','<script>']) assert.equal(parseBybitBtcAddress(invalid),null);
});
test('only verified configured owner sees preview',()=>{
  const output = renderBybitBtcPreview(html,options);
  assert.match(output,/BTC — Bybit/);assert.ok(output.includes(address));
  assert.match(output,/Приём платежей через проект не активирован/);
  for (const extra of [{googleEnabled:false},{financeOwnerEmail:''},{user:null},{user:{...owner,banned:true}},{user:{...owner,emailVerified:false}},{user:{...owner,email:'other@example.test'}}]) assert.equal(renderBybitBtcPreview(html,{...options,...extra}),html);
});
test('invalid config fails closed and no unsafe HTML injection',()=>{
  const output=renderBybitBtcPreview(html,{...options,address:'<script>alert(1)</script>'});
  assert.match(output,/Реквизиты не настроены/);
  assert.doesNotMatch(output,/<script>|bybit-btc-address/);
});
