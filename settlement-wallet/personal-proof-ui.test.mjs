import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPersonalEthProvider,requestEthAccount,postPersonalProof,proofFailureMessage} from './personal-proof-ui.mjs';
const address='0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf';
const other='0x1111111111111111111111111111111111111111';
const provider=(accounts=[address],chain='0x1')=>({request:async({method})=>method==='eth_requestAccounts'?accounts:chain});
test('documented Trust Wallet provider takes priority; ambiguity fails closed',()=>{
 const trust=provider(),generic=provider();assert.equal(selectPersonalEthProvider({trustwallet:{ethereum:trust},ethereum:generic}),trust);
 assert.equal(selectPersonalEthProvider({ethereum:generic}),generic);
 assert.throws(()=>selectPersonalEthProvider({ethereum:{...generic,providers:[trust,generic]}}),/multiple_providers/);
 assert.throws(()=>selectPersonalEthProvider({}),/eth_browser_required/);
});
test('account and chain mismatch are distinct and no signature is requested',async()=>{
 assert.equal(await requestEthAccount(provider(),address),address);
 await assert.rejects(requestEthAccount(provider([other]),address),/wallet_mismatch/);
 await assert.rejects(requestEthAccount(provider([null]),address),/select_single_account/);
 await assert.rejects(requestEthAccount(provider([address],'0x38'),address),/wrong_chain/);
});
test('protected API maps session, registry, malformed response and unavailable network',async()=>{
 const call=fetcher=>postPersonalProof('challenge',{asset:'ETH'},{fetcher});
 await assert.rejects(call(async()=>new Response('',{status:401})),/sign_in_required/);
 await assert.rejects(call(async()=>Response.json({error:'registry_unavailable'},{status:503})),/registry_unavailable/);
 await assert.rejects(call(async()=>new Response('<html>login</html>')),/api_invalid_response/);
 await assert.rejects(call(async()=>{throw TypeError('network')}),/api_unreachable/);
 const result=await call(async(url,opts)=>{assert.equal(url,'/api/account/wallet/personal-proof/challenge');assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');assert.ok(opts.signal);return Response.json({message:'fixture'});});assert.equal(result.message,'fixture');
});
test('diagnostic messages never expose arbitrary wallet errors and identify rejection and phase',()=>{
 assert.match(proofFailureMessage({code:4001},'sign'),/отменены.*Этап: подпись/);
 assert.match(proofFailureMessage(Error('wrong_chain'),'account'),/Ethereum Mainnet/);
 const msg=proofFailureMessage(Error('private fixture data'),'verify');assert.doesNotMatch(msg,/private fixture/);assert.match(msg,/Этап: проверка подписи сервером/);
});
