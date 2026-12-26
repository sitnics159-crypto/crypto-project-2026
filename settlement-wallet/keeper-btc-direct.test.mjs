import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptKeeperDirectBitcoin} from '../wallet/keeper-btc-discovery.mjs';
import {adaptUniSatBitcoin,connectDesktopBitcoin} from './personal-proof-ui.mjs';
import {createBitcoinProofChallenges} from './bitcoin-proof-challenges.mjs';
import {address,witness} from './keeper-btc-test-fixture.mjs';

test('direct Keeper mock converts exact server challenge and real verifier accepts it once',async()=>{
 const s=createBitcoinProofChallenges({configuredAddress:address});const calls=[];
 let challenge,signature;
 const provider={
  isTonkeeper:true,
  async connect(){calls.push('connect');return{address};},
  async signMessage(params){
   calls.push('sign');assert.equal(params.address,address);assert.equal(params.protocol,'bip322');
   assert.equal(Buffer.from(params.message,'hex').toString('utf8'),challenge.message);
   return {address,signature:witness(challenge.message).toString('hex')};
  }
 };
 const result=await connectDesktopBitcoin({wallet:adaptKeeperDirectBitcoin({tonkeeper:{bitcoin:provider}}),address,signal:new AbortController().signal,
  issueChallenge:a=>{challenge=s.issue('session',a);return challenge;},
  verifyProof:(a,sig)=>{signature=sig;assert.equal(s.verify('another-session',a,sig),false);return s.verify('session',a,sig);}
 });
 assert.equal(result,true);assert.equal(s.verify('session',address,signature),false);
 assert.deepEqual(calls,['connect','sign']);
});

test('rejecting connection or signing, wrong account and cancellation never call verifier',async()=>{
 for(const scenario of ['connect','sign','wrong','cancel']){
  let verifies=0,signs=0,issues=0;const abort=new AbortController();
  const declined=()=>Object.assign(Error('rejected'),{code:4001});
  const provider={isTonkeeper:true,
   async connect(){if(scenario==='connect')throw declined();return{address:scenario==='wrong'?address.slice(0,-1)+'q':address};},
   async signMessage(){signs++;throw declined();}
  };
  if(scenario==='cancel')abort.abort();
  const s=createBitcoinProofChallenges({configuredAddress:address});
  await assert.rejects(connectDesktopBitcoin({wallet:adaptKeeperDirectBitcoin({tonkeeper:{bitcoin:provider}}),address,signal:abort.signal,
   issueChallenge:a=>{issues++;return s.issue('session',a);},verifyProof:()=>{verifies++;}}));
  assert.equal(verifies,0);assert.equal(signs,scenario==='sign'?1:0);assert.equal(issues,scenario==='sign'?1:0);
 }
});

test('UniSat explicitly uses BIP-322 simple and real server verifier binds challenge to address/session',async()=>{
 const s=createBitcoinProofChallenges({configuredAddress:address});let challenge,signature,signs=0;
 const unisat={requestAccounts:async()=>[address],getAccounts:async()=>[address],getChain:async()=>({enum:'BITCOIN_MAINNET',network:'livenet'}),async signMessage(message,type){signs++;assert.equal(message,challenge.message);assert.equal(type,'bip322-simple');return witness(message).toString('base64');}};
 const result=await connectDesktopBitcoin({wallet:adaptUniSatBitcoin({unisat}),address,signal:new AbortController().signal,issueChallenge:a=>{challenge=s.issue('session',a);return challenge;},verifyProof:(a,sig)=>{signature=sig;assert.equal(s.verify('other',a,sig),false);return s.verify('session',a,sig);}});
 assert.equal(result,true);assert.equal(signs,1);assert.equal(s.verify('session',address,signature),false);
});
test('UniSat rejects wrong chain/account, account switch, malformed signature and missing provider',async()=>{
 assert.equal(adaptUniSatBitcoin({}),null);
 for(const mode of ['wrong-chain','wrong-account','switch','malformed']){
  const other=address.slice(0,-1)+'q';let current=mode==='wrong-account'?other:address;let verified=0,signs=0;
  const unisat={requestAccounts:async()=>[current],getAccounts:async()=>[current],getChain:async()=>({enum:mode==='wrong-chain'?'FRACTAL_BITCOIN_MAINNET':'BITCOIN_MAINNET',network:'livenet'}),async signMessage(message){signs++;if(mode==='switch')current=other;return mode==='malformed'?'invalid':witness(message).toString('base64');}};
  const s=createBitcoinProofChallenges({configuredAddress:address});
  await assert.rejects(connectDesktopBitcoin({wallet:adaptUniSatBitcoin({unisat}),address,signal:new AbortController().signal,issueChallenge:a=>s.issue('session',a),verifyProof:()=>verified++}));
  assert.equal(verified,0);assert.equal(signs,mode==='switch'||mode==='malformed'?1:0);
 }
});
