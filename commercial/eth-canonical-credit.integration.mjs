import {initializeReceiptInbox} from '../server/commercial-db-receipts.mjs';
import pg from 'pg';
import assert from 'node:assert/strict';
import {reconcileEthCredit} from './eth-canonical-credit.mjs';
const url='postgres://test:test@127.0.0.1:5432/receipt_test';
assert.equal(process.env.DATABASE_URL,url);
const pool=new pg.Pool({connectionString:url,max:10});
const hash='0x'+'ab'.repeat(32),blockHash='0x'+'cd'.repeat(32),to='0x'+'12'.repeat(20);
const input={channel:'ethereum',currency:'ETH',amount:'100',reference:hash,chainId:1};
const options=()=>{let i=0;const values=['0x1',{hash,to,value:'0x64',input:'0x',blockNumber:'0x10',blockHash},{transactionHash:hash,to,status:'0x1',blockNumber:'0x10',blockHash},{number:'0x11'},{number:'0x10',hash:blockHash}];return {fetcher:async(u,o)=>new Response(JSON.stringify({jsonrpc:'2.0',id:JSON.parse(o.body).id,result:values[i++]}))};};
try{
 assert.equal(await initializeReceiptInbox({url,localTest:true}),'ready');
 assert.equal(await initializeReceiptInbox({url,localTest:true}),'ready');
 const results=await Promise.all(Array.from({length:10},()=>reconcileEthCredit(pool,input,to,options())));
 assert.equal(results.filter(r=>r.status==='staged_credit').length,1);
 assert.equal(results.filter(r=>r.status==='already_staged').length,9);
 assert.equal((await reconcileEthCredit(pool,{...input,amount:'101'},to,options())).status,'unverified');
 const rows=await pool.query('SELECT amount::text FROM commercial_receipts.eth_credits');
 assert.equal(rows.rowCount,1);assert.equal(rows.rows[0].amount,'100');
 console.log('Ten concurrent requests, one staged ETH credit, altered amount rejected.');
}finally{await pool.end();}
