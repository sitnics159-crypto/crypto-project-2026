import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandboxInvoice } from './payment-sandbox.mjs';
const input={recipient:'0x'+'1'.repeat(40),amountWei:'1000000000000000',now:1000};
test('creates unique immutable Sepolia invoices',()=>{const a=createSandboxInvoice(input),b=createSandboxInvoice(input);assert.notEqual(a.id,b.id);assert.equal(a.chainId,11155111);assert.equal(a.expiresAt,901000);assert.equal(a.amountWei,input.amountWei);assert.ok(Object.isFrozen(a));});
test('rejects invalid amounts, recipients and expiry',()=>{for(const amountWei of ['0','-1','1.5','01',1])assert.throws(()=>createSandboxInvoice({...input,amountWei}));assert.throws(()=>createSandboxInvoice({...input,recipient:'0x'+'0'.repeat(40)}));assert.throws(()=>createSandboxInvoice({...input,ttlSeconds:0}));});
