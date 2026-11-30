import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSandboxInvoice } from './payment-sandbox.mjs';
import { openSandboxLedger } from './payment-ledger.mjs';
test('settlement survives restart and rejects duplicate hash across invoices',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ledger-'));
 let ledger;
 try {
 const path=join(dir,'payments.sqlite');
 const input={recipient:'0x'+'1'.repeat(40),payer:'0x'+'a'.repeat(40),amountWei:'100',now:1000};
 const a=createSandboxInvoice(input),b=createSandboxInvoice(input);
 const e={chainId:11155111,success:true,asset:'ETH',hash:'0x'+'a'.repeat(64),recipient:a.recipient,sender:a.payer,amountWei:'100',confirmations:12,timestamp:2000};
 ledger=openSandboxLedger(path);ledger.add(a);ledger.add(b);
 assert.equal(ledger.isActivated(a.id),false);
 assert.equal(ledger.settle(a.id,{...e,confirmations:1},3000),false);
 assert.equal(ledger.settle(a.id,e,3000),true);
 assert.equal(ledger.isActivated(a.id),true);
 ledger.close();ledger=openSandboxLedger(path);
 assert.equal(ledger.isActivated(a.id),true);
 assert.equal(ledger.isActivated(b.id),false);
 assert.equal(ledger.settle(a.id,e,3000),false);
 assert.equal(ledger.settle(b.id,{...e,hash:e.hash.toUpperCase().replace('0X','0x')},3000),false);
 assert.equal(ledger.settle(b.id,{...e,hash:'0x'+'b'.repeat(64)},3000),true);
 } finally {ledger?.close();rmSync(dir,{recursive:true,force:true});}
});
