import test from 'node:test';
import assert from 'node:assert/strict';
import {connectExternalOwner} from './walletconnect-owner.mjs';
const address='0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf';
const projectId='ab'.repeat(16);
globalThis.location={origin:'https://crypto-project-2026.onrender.com'};
function mock(namespaces={eip155:{methods:['personal_sign'],accounts:['eip155:1:'+address]}}){
 const state={disconnected:0,requests:[]};
 const sdk={session:null,on(){},removeListener(){},async connect(o){state.options=o;this.session={namespaces,peer:{metadata:{name:'Trust Wallet'}}};return this.session;},async disconnect(){state.disconnected++;this.session=null;},async request(input,chain){state.requests.push([input,chain]);return 'fixture_signature';}};
 return {state,UniversalProvider:{async init(options){state.init=options;return sdk;}}};
}
test('personal session is isolated and only personal_sign on chain 1 is permitted',async()=>{
 const m=mock();const result=await connectExternalOwner({UniversalProvider:m.UniversalProvider,projectId,personal:true,renderQr(){},connectPersonalOwner:async({provider})=>{
  assert.deepEqual(await provider.request({method:'eth_requestAccounts'}),[address]);assert.equal(await provider.request({method:'eth_chainId'}),'0x1');
  await assert.rejects(provider.request({method:'eth_sendTransaction'}),/Method not permitted/);
  assert.equal(await provider.request({method:'personal_sign',params:['message',address]}),'fixture_signature');return 'personal fixture';
 }});
 assert.equal(result,'personal fixture');assert.equal(m.state.init.customStoragePrefix,'cryptos-wallet-2027');
 assert.equal(m.state.init.metadata.name,'CryptoS Wallet2027');assert.deepEqual(m.state.options.namespaces.eip155.methods,['personal_sign']);assert.deepEqual(m.state.options.namespaces.eip155.chains,['eip155:1']);assert.equal(m.state.requests.length,1);assert.equal(m.state.disconnected,1);
});
test('broader permission or additional account is rejected and session disconnected',async()=>{
 for(const ns of [{methods:['personal_sign','eth_sendTransaction'],accounts:['eip155:1:'+address]},{methods:['personal_sign'],accounts:['eip155:1:'+address,'eip155:137:'+address]}]){
 const m=mock({eip155:ns});let calls=0;
 await assert.rejects(connectExternalOwner({UniversalProvider:m.UniversalProvider,projectId,personal:true,renderQr(){},connectPersonalOwner:async()=>{calls++;}}));
 assert.equal(calls,0);assert.equal(m.state.disconnected,1);
 }
});
