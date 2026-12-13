import pg from 'pg';
import {stageScreenedUsdt} from './ton-screened-inbox.mjs';
import {installReceiptInbox} from './dual-channel-persistence.mjs';
import assert from 'node:assert/strict';
import {screenUsdtTransfer} from './ton-usdt-composed-screen.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
const owner='0:'+'ab'.repeat(32),wallet='0:'+'cd'.repeat(32),reference='ef'.repeat(32),message='12'.repeat(32),recipient='34'.repeat(32),amount='1234567';
const b=h=>Buffer.from(h,'hex').toString('base64');
const input={channel:'ton',currency:'USDT',network:'mainnet',reference,amount};
const tx={hash:b(recipient),account:wallet,mc_block_seqno:100,description:{aborted:false,compute_ph:{success:true}},in_msg:{destination:wallet,hash:b(message),bounced:false}};
const fixtures=[{jetton_transfers:[{transaction_hash:b(reference),transaction_aborted:false,destination:owner,jetton_master:USDT_MASTER,amount}]},{transactions:[{hash:b(reference),description:{aborted:false},out_msgs:[{destination:wallet,opcode:'0x178d4519',hash:b(message)}]}]},{wallet_address:{address:wallet},jetton:{address:USDT_MASTER,decimals:6}},{transactions:[tx]},{hash:recipient,account:{address:wallet},success:true,aborted:false,in_msg:{hash:message,destination:{address:wallet},bounced:false,op_code:'0x178d4519',decoded_body:{amount}}},{last:{workchain:-1,seqno:112}}];

const url='postgres://test:test@127.0.0.1:5432/receipt_test';
assert.equal(process.env.DATABASE_URL,url,'Disposable database only');
const pool=new pg.Pool({connectionString:url,max:10});
const options=()=>{let i=0;return {fetcher:async()=>new Response(JSON.stringify(fixtures[i++]))};};
try{
 await installReceiptInbox(pool);
 const results=await Promise.all(Array.from({length:10},()=>stageScreenedUsdt(pool,input,owner,options())));
 assert.ok(results.every(r=>r.status==='staged_unverified'));
 const rows=await pool.query('SELECT amount::text,status FROM commercial_receipts.inbox WHERE receipt_key=$1',['ton:mainnet:'+reference]);
 assert.equal(rows.rowCount,1);
 assert.equal(rows.rows[0].amount,amount);
 assert.equal(rows.rows[0].status,'unverified');
 console.log('Ten concurrent requests, one unverified receipt, no credit.');
}finally{await pool.end();}
