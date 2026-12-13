import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandboxInvoice, verifySandboxEvidence } from './sepolia-payment-sandbox.mjs';
const input={recipient:'0x'+'1'.repeat(40),payer:'0x'+'a'.repeat(40),amountWei:'1000000000000000',now:1000};
test('creates unique immutable Sepolia invoices',()=>{const a=createSandboxInvoice(input),b=createSandboxInvoice(input);assert.notEqual(a.id,b.id);assert.equal(a.chainId,11155111);assert.equal(a.expiresAt,901000);assert.equal(a.amountWei,input.amountWei);assert.ok(Object.isFrozen(a));});
test('rejects invalid amounts, recipients and expiry',()=>{for(const amountWei of ['0','-1','1.5','01',1])assert.throws(()=>createSandboxInvoice({...input,amountWei}));assert.throws(()=>createSandboxInvoice({...input,recipient:'0x'+'0'.repeat(40)}));assert.throws(()=>createSandboxInvoice({...input,ttlSeconds:0}));});

test('validates trusted synthetic evidence and rejects mismatches',()=>{
 const invoice=createSandboxInvoice(input);
 const e={chainId:11155111,success:true,asset:'ETH',hash:'0x'+'a'.repeat(64),recipient:input.recipient,sender:input.payer,amountWei:input.amountWei,confirmations:12,timestamp:2000};
 assert.equal(verifySandboxEvidence(invoice,e,3000),true);
 for(const patch of [{chainId:1},{success:false},{asset:'USDC'},{amountWei:'1'},{recipient:'0x'+'2'.repeat(40)},{confirmations:11},{timestamp:999},{hash:'bad'}]) assert.equal(verifySandboxEvidence(invoice,{...e,...patch},3000),false);
 assert.equal(verifySandboxEvidence(invoice,e,invoice.expiresAt+1),false);
});

test('sandbox lifecycle: invoice, rejected payment, confirmed payment',()=>{
 const invoice=createSandboxInvoice(input);
 const evidence={chainId:11155111,success:true,asset:'ETH',hash:'0x'+'b'.repeat(64),recipient:invoice.recipient,sender:invoice.payer,amountWei:invoice.amountWei,confirmations:0,timestamp:2000};
 assert.equal(verifySandboxEvidence(invoice,evidence,3000),false);
 assert.equal(verifySandboxEvidence(invoice,{...evidence,confirmations:12},3000),true);
 assert.equal(verifySandboxEvidence({...invoice,status:'paid'},{...evidence,confirmations:12},3000),false);
});


test('rejects wrong or missing payer',()=>{
 const invoice=createSandboxInvoice(input);
 const e={chainId:11155111,success:true,asset:'ETH',hash:'0x'+'a'.repeat(64),recipient:invoice.recipient,sender:invoice.payer,amountWei:invoice.amountWei,confirmations:12,timestamp:2000};
 assert.equal(verifySandboxEvidence(invoice,e,3000),true);
 for(const sender of [undefined,'0x'+'c'.repeat(40)]) assert.equal(verifySandboxEvidence(invoice,{...e,sender},3000),false);
});
