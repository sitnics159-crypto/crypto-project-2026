import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {installReceiptInbox} from './dual-channel-persistence.mjs';
import {installTonCreditLedger,reconcileTonReceipt} from './ton-credit-ledger.mjs';
test('credit gate and concurrent replay',async()=>{
 const url=process.env.RECEIPT_TEST_DATABASE_URL;
 assert.equal(url,'postgres://test:test@127.0.0.1:5432/receipt_test');
 const pool=new Pool({connectionString:url,max:10});
 try{
  await installReceiptInbox(pool);await installTonCreditLedger(pool);
  const input={channel:'ton',currency:'USDT',network:'mainnet',reference:'ef'.repeat(32),amount:'1000000'};
  assert.equal((await reconcileTonReceipt(pool,input)).status,'unverified');
  assert.equal((await reconcileTonReceipt(pool,input,{verifyRecipientCredit:async()=>false})).status,'unverified');
  const fixture={verifyRecipientCredit:async()=>true};
  const results=await Promise.all(Array.from({length:10},()=>reconcileTonReceipt(pool,input,fixture)));
  assert.equal(results.filter(r=>r.status==='credited').length,1);
  assert.equal(results.filter(r=>r.status==='already_credited').length,9);
  await assert.rejects(reconcileTonReceipt(pool,{...input,amount:'2'},fixture),/Conflicting receipt/);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_receipts.ton_credits')).rows[0].n,1);
 }finally{await pool.end();}
});
