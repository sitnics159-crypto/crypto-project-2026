import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkEthereumEvidence,paynetVerificationStatus} from './dual-channel-verification.mjs';
const hash='0x'+'ab'.repeat(32), blockHash='0x'+'cd'.repeat(32), to='0x'+'12'.repeat(20);
const input={channel:'ethereum',currency:'ETH',amount:'100',reference:hash,chainId:1};
const evidence={chainId:'0x1',transaction:{hash,to,value:'0x64',input:'0x',blockNumber:'0x10',blockHash},receipt:{transactionHash:hash,to,status:'0x1',blockNumber:'0x10',blockHash},finalizedBlock:{number:'0x11'},canonicalBlock:{number:'0x10',hash:blockHash}};
test('accept matching finalized evidence only',()=>{assert.equal(checkEthereumEvidence(input,evidence,to),true);for(const bad of [{...evidence,chainId:'0xaa36a7'},{...evidence,receipt:{...evidence.receipt,status:'0x0'}},{...evidence,transaction:{...evidence.transaction,value:'0x65'}},{...evidence,finalizedBlock:{number:'0xf'}},{...evidence,canonicalBlock:{...evidence.canonicalBlock,hash:'0x'+'ef'.repeat(32)}}])assert.equal(checkEthereumEvidence(input,bad,to),false);assert.equal(checkEthereumEvidence(input,evidence,'0x'+'34'.repeat(20)),false);});
test('Paynet never self-confirms',()=>assert.equal(paynetVerificationStatus(),'unverified'));
