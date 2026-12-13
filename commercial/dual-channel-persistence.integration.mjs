import {initializeReceiptInbox} from '../server/commercial-db-receipts.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {recordReceipt} from './dual-channel-persistence.mjs';
test('persistent receipt replay across independent sessions',async()=>{
 const url=process.env.RECEIPT_TEST_DATABASE_URL;
 assert.equal(url,'postgres://test:test@127.0.0.1:5432/receipt_test');
 const pool=new Pool({connectionString:url,max:10});
 try {
  assert.equal(await initializeReceiptInbox({url,localTest:true}),'ready');
  assert.equal(await initializeReceiptInbox({url,localTest:true}),'ready');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_receipts.ton_canonical_credits')).rows[0].n,0);
  const index=await pool.query("SELECT indexdef FROM pg_indexes WHERE schemaname='commercial_receipts' AND indexname='ton_canonical_recipient_tx_unique'");
  assert.equal(index.rowCount,1);
  assert.match(index.rows[0].indexdef,/CREATE UNIQUE INDEX/);
  const fiat={channel:'paynet',currency:'EUR',amount:'1234',reference:'fixture-1'};
  const eth={channel:'ethereum',currency:'ETH',amount:'1000000000000000000',reference:'0x'+'ab'.repeat(32),chainId:1};
  const ton={channel:'ton',currency:'USDT',amount:'1000000',reference:'cd'.repeat(32),network:'mainnet'};
  for(const receipt of [fiat,eth,ton]){
   const rows=await Promise.all(Array.from({length:10},()=>recordReceipt(pool,receipt)));
   assert.ok(rows.every(r=>r.status==='unverified'&&r.amount===receipt.amount));
   await assert.rejects(recordReceipt(pool,{...receipt,amount:'1'}),/Conflicting receipt/);
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_receipts.inbox')).rows[0].n,3);
 } finally {await pool.end();}
});
