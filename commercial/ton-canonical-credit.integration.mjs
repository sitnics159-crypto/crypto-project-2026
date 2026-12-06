import assert from 'node:assert/strict';
import pg from 'pg';
import {installReceiptInbox} from './dual-channel-persistence.mjs';
import {installCanonicalTonCredits,reconcileCanonicalTonCredit} from './ton-canonical-credit.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
const url=process.env.DATABASE_URL;
assert.equal(url,'postgres://test:test@127.0.0.1:5432/receipt_test');
const pool=new pg.Pool({connectionString:url,max:10});
const owner='0:'+'ab'.repeat(32), wallet='0:'+'cd'.repeat(32);
const input={channel:'ton',currency:'USDT',network:'mainnet',reference:'91'.repeat(32),amount:'1000000'};
const verifyEvidence=async r=>({network:'mainnet',master:USDT_MASTER,owner,recipientJettonWallet:wallet,derivedJettonWallet:wallet,sourceTransactionHash:r.reference,recipientTransactionHash:'92'.repeat(32),inboundMessageHash:'93'.repeat(32),outboundMessageHash:'93'.repeat(32),recipientSuccess:true,recipientAborted:false,finalized:true,operation:'internal_transfer',amount:r.amount});
try{
 await installReceiptInbox(pool);await installCanonicalTonCredits(pool);
 assert.equal((await reconcileCanonicalTonCredit(pool,input)).status,'unverified');
 const opts={verifyEvidence,expectedOwner:owner};
 const results=await Promise.all(Array.from({length:10},(_,i)=>reconcileCanonicalTonCredit(pool,{...input,reference:(100+i).toString(16).repeat(32)},opts)));
 assert.equal(results.filter(x=>x.status==='credited').length,1);
 assert.equal(results.filter(x=>x.status==='already_credited').length,9);
 await assert.rejects(reconcileCanonicalTonCredit(pool,{...input,amount:'1000001'},opts));
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_receipts.inbox WHERE receipt_key=$1',['ton:mainnet:'+'f7'.repeat(32)])).rows[0].n,0);
 await assert.rejects(reconcileCanonicalTonCredit(pool,{...input,reference:'f7'.repeat(32)},{expectedOwner:owner,verifyEvidence:async r=>({...await verifyEvidence(r),inboundMessageHash:'94'.repeat(32),outboundMessageHash:'94'.repeat(32)})}),{code:'23505'});
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_receipts.ton_canonical_credits')).rows[0].n,1);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial_receipts.inbox WHERE receipt_key=$1',['ton:mainnet:'+'f7'.repeat(32)])).rows[0].n,0);
}finally{await pool.end();}
