import {test} from 'node:test';
import assert from 'node:assert/strict';
import {screenUsdtTransfer} from './ton-usdt-composed-screen.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
const owner='0:'+'ab'.repeat(32),wallet='0:'+'cd'.repeat(32),reference='ef'.repeat(32),message='12'.repeat(32),recipient='34'.repeat(32),amount='1234567';
const b=h=>Buffer.from(h,'hex').toString('base64');
const input={channel:'ton',currency:'USDT',network:'mainnet',reference,amount};
const tx={hash:b(recipient),account:wallet,mc_block_seqno:100,description:{aborted:false,compute_ph:{success:true}},in_msg:{destination:wallet,hash:b(message),bounced:false}};
const fixtures=[{jetton_transfers:[{transaction_hash:b(reference),transaction_aborted:false,destination:owner,jetton_master:USDT_MASTER,amount}]},{transactions:[{hash:b(reference),description:{aborted:false},out_msgs:[{destination:wallet,opcode:'0x178d4519',hash:b(message)}]}]},{wallet_address:{address:wallet},jetton:{address:USDT_MASTER,decimals:6}},{transactions:[tx]},{hash:recipient,account:{address:wallet},success:true,aborted:false,in_msg:{hash:message,destination:{address:wallet},bounced:false,op_code:'0x178d4519',decoded_body:{amount}}},{last:{workchain:-1,seqno:112}}];
test('all six gates required; no credit authorization',async()=>{
 const run=async(fail=-1)=>{let i=0;return screenUsdtTransfer(input,owner,{fetcher:async()=>{const n=i++;return new Response(JSON.stringify(fixtures[n]),{status:n===fail?503:200});}});};
 assert.equal(await run(),'candidate');
 for(let i=0;i<fixtures.length;i++)assert.equal(await run(i),'unverified');
});
