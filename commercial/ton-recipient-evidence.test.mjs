import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkTonRecipientEvidence as check} from './ton-recipient-evidence.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
const input={channel:'ton',currency:'USDT',network:'mainnet',amount:'1000000',reference:'ab'.repeat(32)};
const owner='0:'+'cd'.repeat(32),wallet='0:'+'ef'.repeat(32),msg='12'.repeat(32);
const e={network:'mainnet',master:USDT_MASTER,owner,recipientJettonWallet:wallet,derivedJettonWallet:wallet,sourceTransactionHash:input.reference,recipientTransactionHash:'34'.repeat(32),inboundMessageHash:msg,outboundMessageHash:msg,recipientSuccess:true,recipientAborted:false,finalized:true,operation:'internal_transfer',amount:input.amount};
test('synthetic recipient evidence contract',()=>{assert.equal(check(input,e,owner),true);for(const bad of [{finalized:false},{recipientAborted:true},{recipientSuccess:false},{owner:wallet},{master:wallet},{derivedJettonWallet:owner},{inboundMessageHash:'56'.repeat(32)},{amount:'1'},{recipientTransactionHash:input.reference},{operation:'transfer'}])assert.equal(check(input,{...e,...bad},owner),false);assert.equal(check(input,null,owner),false);});
