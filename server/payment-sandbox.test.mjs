import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandboxInvoice, verifySandboxEvidence } from './payment-sandbox.mjs';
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

// Include durable ledger tests in the existing CI entry point.
import './payment-ledger.test.mjs';

import './payment-rpc.test.mjs';

process.env.PAYMENT_RPC_URL ??= 'https://ethereum-sepolia-rpc.publicnode.com';
await import('./payment-rpc-live.test.mjs');

test('integration: RPC evidence to durable sandbox entitlement',async()=>{
 const {createSandboxRpc}=await import('./payment-rpc.mjs');
 const {openSandboxLedger}=await import('./payment-ledger.mjs');
 const invoice=createSandboxInvoice(input), hash='0x'+'c'.repeat(64), blockHash='0x'+'d'.repeat(64);
 const replies={eth_chainId:'0xaa36a7',eth_getTransactionByHash:{hash,blockHash,from:invoice.payer,to:invoice.recipient,input:'0x',value:'0x'+BigInt(invoice.amountWei).toString(16)},eth_getTransactionReceipt:{transactionHash:hash,blockHash,blockNumber:'0x10',status:'0x1'},eth_getBlockByNumber:{hash:blockHash,timestamp:'0x2'},eth_blockNumber:'0x1b'};
 const rpc=createSandboxRpc('https://rpc.example',async(_,opts)=>({ok:true,json:async()=>({id:1,result:replies[JSON.parse(opts.body).method]})}));
 const ledger=openSandboxLedger(':memory:');
 try {ledger.add(invoice);assert.equal(ledger.isActivated(invoice.id),false);assert.equal(ledger.settle(invoice.id,await rpc(hash),3000),true);assert.equal(ledger.isActivated(invoice.id),true);assert.equal(ledger.settle(invoice.id,await rpc(hash),3000),false);} finally {ledger.close();}
});

test('payer-bound invoice rejects foreign or missing sender',()=>{
 const payer='0x'+'a'.repeat(40);
 const invoice=createSandboxInvoice({...input,payer});
 const evidence={chainId:11155111,success:true,asset:'ETH',hash:'0x'+'b'.repeat(64),recipient:invoice.recipient,amountWei:invoice.amountWei,confirmations:12,timestamp:2000};
 assert.equal(verifySandboxEvidence(invoice,{...evidence,sender:payer},3000),true);
 assert.equal(verifySandboxEvidence(invoice,{...evidence,sender:'0x'+'c'.repeat(40)},3000),false);
 assert.equal(verifySandboxEvidence(invoice,{...evidence,sender:undefined},3000),false);
 assert.throws(()=>createSandboxInvoice({...input,payer:'invalid'}));
});

 test('payment service rejects malformed requests before RPC or ledger access',async()=>{
 const {createSandboxPaymentService}=await import('./payment-service.mjs');
 let calls=0;
 const service=createSandboxPaymentService({endpoint:'https://rpc.example',ledger:{belongsToPayer(){return true;},settle(){calls++;}},fetcher:async()=>{calls++;throw new Error('unexpected RPC');}});
 await assert.rejects(service.confirmForPayer('invoice','bad',input.payer),/Invalid payment request/);
 await assert.rejects(service.confirmForPayer(null,'0x'+'a'.repeat(64),input.payer),/Invalid payment request/);
 assert.equal(calls,0);
 });

test('payment service fails closed when RPC is unavailable',async()=>{
 const {createSandboxPaymentService}=await import('./payment-service.mjs');
 let settlements=0;
 const service=createSandboxPaymentService({endpoint:'https://rpc.example',ledger:{belongsToPayer(){return true;},settle(){settlements++;}},fetcher:async()=>({ok:false,status:503})});
 await assert.rejects(service.confirmForPayer('invoice','0x'+'a'.repeat(64),input.payer),/RPC unavailable/);
 assert.equal(settlements,0);
});

test('rejects missing payer and legacy unbound invoices',()=>{
 assert.throws(()=>createSandboxInvoice({...input,payer:undefined}),/Invalid payer/);
 const invoice=createSandboxInvoice(input);
 const evidence={chainId:11155111,success:true,asset:'ETH',hash:'0x'+'a'.repeat(64),recipient:invoice.recipient,sender:invoice.payer,amountWei:invoice.amountWei,confirmations:12,timestamp:2000};
 assert.equal(verifySandboxEvidence({...invoice,payer:undefined},evidence,3000),false);
});

test('payment service passes trusted RPC evidence to ledger and preserves rejection',async()=>{
 const {createSandboxPaymentService}=await import('./payment-service.mjs');
 const hash='0x'+'c'.repeat(64),blockHash='0x'+'d'.repeat(64),sender='0x'+'a'.repeat(40);
 const replies={eth_chainId:'0xaa36a7',eth_getTransactionByHash:{hash,blockHash,from:sender,to:input.recipient,input:'0x',value:'0x64'},eth_getTransactionReceipt:{transactionHash:hash,blockHash,blockNumber:'0x10',status:'0x1'},eth_getBlockByNumber:{hash:blockHash,timestamp:'0x2'},eth_blockNumber:'0x1b'};
 let calls=0;
 const service=createSandboxPaymentService({endpoint:'https://rpc.example',fetcher:async(_,opts)=>({ok:true,json:async()=>({id:1,result:replies[JSON.parse(opts.body).method]})}),ledger:{belongsToPayer(){return true;},settle(id,evidence,now){calls++;assert.equal(id,'invoice');assert.equal(evidence.sender,sender);assert.equal(evidence.hash,hash);assert.equal(evidence.amountWei,'100');assert.equal(evidence.confirmations,12);assert.ok(Number.isSafeInteger(now));return false;}}});
 assert.equal(await service.confirmForPayer('invoice',hash,sender),false);assert.equal(calls,1);
});

test('payment service settles a payer-bound invoice only once',async()=>{
 const {createSandboxPaymentService}=await import('./payment-service.mjs');
 const {openSandboxLedger}=await import('./payment-ledger.mjs');
 const timestamp=Math.floor(Date.now()/1000)*1000;
 const invoice=createSandboxInvoice({...input,now:timestamp-1000});
 const hash='0x'+'e'.repeat(64),blockHash='0x'+'f'.repeat(64);
 const replies={eth_chainId:'0xaa36a7',eth_getTransactionByHash:{hash,blockHash,from:invoice.payer,to:invoice.recipient,input:'0x',value:'0x'+BigInt(invoice.amountWei).toString(16)},eth_getTransactionReceipt:{transactionHash:hash,blockHash,blockNumber:'0x10',status:'0x1'},eth_getBlockByNumber:{hash:blockHash,timestamp:'0x'+(timestamp/1000).toString(16)},eth_blockNumber:'0x1b'};
 const ledger=openSandboxLedger(':memory:');
 try {ledger.add(invoice);const service=createSandboxPaymentService({ledger,endpoint:'https://rpc.example',fetcher:async(_,opts)=>({ok:true,json:async()=>({id:1,result:replies[JSON.parse(opts.body).method]})})});assert.equal(await service.confirmForPayer(invoice.id,hash,invoice.payer),true);assert.equal(ledger.isActivated(invoice.id),true);assert.equal(await service.confirmForPayer(invoice.id,hash,invoice.payer),false);} finally {ledger.close();}
});

test('payer-scoped confirmation denies foreign and missing payer before RPC',async()=>{
 const {createSandboxPaymentService}=await import('./payment-service.mjs');
 const {openSandboxLedger}=await import('./payment-ledger.mjs');
 const ledger=openSandboxLedger(':memory:');
 try {const invoice=createSandboxInvoice(input);ledger.add(invoice);let calls=0;
 const service=createSandboxPaymentService({ledger,endpoint:'https://rpc.example',fetcher:async()=>{calls++;throw new Error('Unexpected RPC');}});
 for(const payer of [undefined,'0x'+'c'.repeat(40)]) assert.equal(await service.confirmForPayer(invoice.id,'0x'+'a'.repeat(64),payer),false);
 assert.equal(ledger.belongsToPayer(invoice.id,invoice.payer),true);assert.equal(calls,0);assert.equal(ledger.isActivated(invoice.id),false);
 }finally{ledger.close();}
});

test('wallet challenge binds session, expires and cannot be replayed',async()=>{
 const {createWalletChallenges}=await import('./payment-wallet-challenge.mjs');
 let now=1000,calls=0;const payer='0x'+'a'.repeat(40),sig='0x'+'b'.repeat(130);
 const challenges=createWalletChallenges({origin:'https://example.com',clock:()=>now,verifySignature:async()=>{calls++;return payer;}});
 const a=challenges.issue(payer,'session');
 assert.equal(await challenges.consume(a.nonce,sig,'foreign'),null);assert.equal(calls,0);
 assert.equal(await challenges.consume(a.nonce,sig,'session'),payer);
 assert.equal(await challenges.consume(a.nonce,sig,'session'),null);
 const b=challenges.issue(payer,'session');now=b.expiresAt;
 assert.equal(await challenges.consume(b.nonce,sig,'session'),null);assert.equal(calls,1);
});
