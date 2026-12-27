import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptKeeperDirectBitcoin} from '../wallet/keeper-btc-discovery.mjs';
import {adaptUniSatBitcoin,adaptMetaMaskBitcoin,discoverMetaMaskBitcoin,waitForMetaMaskBitcoin,metaMaskBitcoinLaunchHref,connectDesktopBitcoin} from './personal-proof-ui.mjs';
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


const metaWallet=(accounts,signMessage,name='MetaMask',chains=['bitcoin:mainnet'])=>({name,chains,features:{
 'bitcoin:connect':{async connect(options){assert.deepEqual(options,{purposes:['payment']});return {accounts};}},
 'bitcoin:signMessage':{signMessage}
}});
test('MetaMask accepts actual BIP-322 witness for exact server challenge only once',async()=>{
 for(const format of ['bytes','base64','smp']){
  const s=createBitcoinProofChallenges({configuredAddress:address});let challenge,signature;
  const account={address,chains:['bitcoin:mainnet']};
  const meta=metaWallet([account],async input=>{
   assert.equal(input.account,account);assert.equal(input.message,challenge.message);
   const w=witness(input.message);const sig=format==='bytes'?new Uint8Array(w):format==='smp'?'smp'+w.toString('base64'):w.toString('base64');
   return [{signature:sig}];
  });
  const result=await connectDesktopBitcoin({wallet:adaptMetaMaskBitcoin(meta),address,signal:new AbortController().signal,
   issueChallenge:a=>{challenge=s.issue('session',a);return challenge;},
   verifyProof:(a,sig)=>{signature=sig;assert.equal(s.verify('other',a,sig),false);return s.verify('session',a,sig);}});
  assert.equal(result,true);assert.equal(s.verify('session',address,signature),false);
 }
});
test('MetaMask wrong network, address, rejection, legacy signature or malformed response fail closed',async()=>{
 for(const mode of ['wrong-chain','wrong-address','rejected','legacy','malformed','wrong-signer']){
  const account={address:mode==='wrong-address'?address.slice(0,-1)+'q':address,chains:[mode==='wrong-chain'?'bitcoin:testnet':'bitcoin:mainnet']};
  let verifies=0,issues=0;
  const meta=metaWallet([account],async ({message})=>{
   if(mode==='rejected')throw Object.assign(Error('rejected'),{code:4001});
   if(mode==='legacy')return [{signature:new Uint8Array(65).fill(31)}];
   if(mode==='malformed')return [{signature:'invalid'}];
   if(mode==='wrong-signer')return [{address:'other',signature:witness(message)}];
   throw Error('unexpected signing');
  });
  const s=createBitcoinProofChallenges({configuredAddress:address});
  await assert.rejects(connectDesktopBitcoin({wallet:adaptMetaMaskBitcoin(meta),address,signal:new AbortController().signal,issueChallenge:a=>{issues++;return s.issue('session',a);},verifyProof:()=>verifies++}));
  assert.equal(verifies,0);if(mode.startsWith('wrong-')&&mode!=='wrong-signer')assert.equal(issues,0);
 }
});
test('MetaMask discovery excludes Keeper and Trust and rejects ambiguous registration',()=>{
 const t=new EventTarget();const account={address};const m=metaWallet([account],async()=>[]);
 const send=event=>event.detail.register(metaWallet([account],async()=>[],'Keeper'),metaWallet([account],async()=>[],'Trust Wallet'),m);
 t.addEventListener('wallet-standard:app-ready',send);
 const d=discoverMetaMaskBitcoin(t);assert.equal(d.select()?.name,'MetaMask');
 t.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>api.register(metaWallet([account],async()=>[]))}));
 assert.equal(d.select(),null);d.close();
});

test('MetaMask early registration, unregister, late discovery and mobile cancellation',async()=>{
 const target=new EventTarget(),wallet=metaWallet([{address}],async()=>[]);
 const discovery=discoverMetaMaskBitcoin(target);
 let unregister;
 target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>{unregister=api.register(wallet);}}));
 assert.equal(discovery.count(),1);assert.equal(typeof unregister,'function');unregister();assert.equal(discovery.count(),0);
 let announcements=0;
 target.addEventListener('wallet-standard:app-ready',event=>{if(++announcements===2)event.detail.register(wallet);});
 const controller=new AbortController();
 assert.equal((await waitForMetaMaskBitcoin(discovery,controller.signal,{intervalMs:5})).name,'MetaMask');
 discovery.close();assert.equal(discovery.count(),0);
 const pending=discoverMetaMaskBitcoin(new EventTarget());
 const cancelled=new AbortController();const result=waitForMetaMaskBitcoin(pending,cancelled.signal,{intervalMs:1000});
 cancelled.abort();await assert.rejects(result,/wc_cancelled/);pending.close();
});
test('Android MetaMask opens only the canonical wallet page; desktop remains on site',()=>{
 assert.equal(metaMaskBitcoinLaunchHref('Android 12'),'https://link.metamask.io/dapp/cryptos-wallet2027.onrender.com/account/wallet/personal/');
 assert.equal(metaMaskBitcoinLaunchHref('Windows 11'),null);
});
