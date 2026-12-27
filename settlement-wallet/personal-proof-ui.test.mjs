import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPersonalEthProvider,requestEthAccount,postPersonalProof,proofFailureMessage,connectPersonalEthereum,keeperLaunchHref,keeperAndroidPairingHref,setKeeperBtcPairingLink,btcMobileFailure,showPersistedBtcProof,setBtcControlsBusy,reportBtcAttempt} from './personal-proof-ui.mjs';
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

 test('WalletConnect and injected ETH reuse only personal proof endpoints and exact message bytes',async()=>{
 const methods=[],calls=[],msg='CryptoS Wallet2027 personal wallet ownership proof ONLY\nFixture';
 const p={request:async ({method,params})=>{methods.push(method);if(method==='eth_requestAccounts')return [address];if(method==='eth_chainId')return '0x1';assert.equal(method,'personal_sign');assert.equal(Buffer.from(params[0].slice(2),'hex').toString(),msg);assert.equal(params[1],address);return '0x'+'11'.repeat(65);}};
 const post=async(path,body)=>{calls.push([path,body]);return path==='challenge'?{message:msg}:{ownershipVerified:true,financialActivation:false,persisted:false,asset:'ETH',address};};
 assert.equal((await connectPersonalEthereum({provider:p,address,post,hexMessage:true})).ownershipVerified,true);
 assert.deepEqual(methods,['eth_requestAccounts','eth_chainId','personal_sign']);assert.deepEqual(calls.map(x=>x[0]),['challenge','verify']);assert.equal(calls[0][1].rail,'ethereum-mainnet');
 });
 test('wrong account and cancelled request never issue a personal signature challenge',async()=>{
 let calls=0;const post=async()=>{calls++;};await assert.rejects(connectPersonalEthereum({provider:provider([other]),address,post}),/wallet_mismatch/);
 const c=new AbortController();c.abort();await assert.rejects(connectPersonalEthereum({provider:provider(),address,post,signal:c.signal}),/wc_cancelled/);assert.equal(calls,0);
 });

test('Keeper Android launch and WalletConnect pairing use the official package and never put a pairing URI in an HTTPS fallback',()=>{
 const fixture='wc:'+'a'.repeat(64)+'@2?relay-protocol=irn&symKey='+'b'.repeat(64);
 const android='Mozilla/5.0 (Linux; Android 12)';
 assert.equal(keeperLaunchHref('Windows'),'https://github.com/tonkeeper/tonkeeper-web/pull/746');
 assert.match(keeperLaunchHref(android),/^intent:\/\/wallet#Intent;scheme=keeper;package=com\.ton_keeper;S\.browser_fallback_url=/);
 const href=keeperAndroidPairingHref(fixture,android);
 assert.equal(href,'intent:'+fixture.slice(3)+'#Intent;scheme=wc;package=com.ton_keeper;end');
 assert.doesNotMatch(href,/browser_fallback_url|https:/);
 assert.equal(keeperAndroidPairingHref(fixture,'Windows'),null);
 for(const invalid of ['https://bad.example', 'wc:invalid', 'wc:'+'a'.repeat(64)+'@2?x=a#Intent;package=other;end',fixture+'\n'])assert.equal(keeperAndroidPairingHref(invalid,android),null);
});
test('Keeper pairing anchor gets href immediately and clears it on cancellation or pairing',()=>{
 const attrs=new Map();const anchor={hidden:true,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
 const uri='wc:'+'a'.repeat(64)+'@2?relay-protocol=irn&symKey='+'b'.repeat(64);
 assert.equal(setKeeperBtcPairingLink(anchor,uri,'Android'),true);
 assert.equal(anchor.hidden,false);assert.equal(attrs.get('href'),keeperAndroidPairingHref(uri,'Android'));
 assert.equal(setKeeperBtcPairingLink(anchor,null,'Android'),false);
 assert.equal(anchor.hidden,true);assert.equal(attrs.has('href'),false);
});
test('unsupported external signing and unknown errors never report successful BTC proof or echo private error contents',()=>{
 assert.match(btcMobileFailure({code:5101},'fixture'),/не согласовал.*BIP-322/);
 assert.match(btcMobileFailure(Error('Invalid BTC signature response'),'fixture'),/не подтверждена/);
 assert.doesNotMatch(btcMobileFailure(Error('wc:secret'),'инициализация'),/wc:secret/);
});

test('saved BTC proof remains visible during optional repeat verification',()=>{
 const ids=['personal-btc-status','personal-btc-mobile-status','personal-state-BTC','personal-btc-mobile-start','personal-btc-start','personal-btc-unisat-start','personal-btc-metamask-start','personal-btc-cancel','personal-btc-mobile-cancel','personal-btc-attempt','personal-btc-mobile-attempt','personal-btc-proof-note'];
 const elements=new Map(ids.map(id=>[id,{dataset:{btcPersisted:'false'},textContent:'',disabled:false,hidden:false}]));
 const root={getElementById:id=>elements.get(id)};
 assert.equal(showPersistedBtcProof(root),false);
 assert.equal(showPersistedBtcProof(root,{asset:'BTC',ownershipVerified:true,persisted:false,financialActivation:false,paymentsEnabled:false}),false);
 assert.equal(elements.get('personal-btc-metamask-start').disabled,false);
 assert.equal(showPersistedBtcProof(root,{asset:'BTC',ownershipVerified:true,persisted:true,financialActivation:false,paymentsEnabled:false}),true);
 for(const id of ids.slice(0,2)){assert.equal(elements.get(id).dataset.btcPersisted,'true');assert.match(elements.get(id).textContent,/Владение BTC подтверждено/);}
 assert.equal(elements.get('personal-state-BTC').textContent,'BTC Proof · владение подтверждено');
 for(const id of ids.slice(3,7)){
  assert.equal(elements.get(id).disabled,false);
  assert.match(elements.get(id).textContent,/Повторить BTC Proof через/);
 }
 setBtcControlsBusy(root,true);
 for(const id of ids.slice(3,7))assert.equal(elements.get(id).disabled,true);
 reportBtcAttempt(root,'personal-btc-attempt','Новая подпись не подтверждена.');
 assert.match(elements.get('personal-btc-status').textContent,/Владение BTC подтверждено/);
 assert.equal(elements.get('personal-btc-attempt').hidden,false);
 assert.equal(showPersistedBtcProof(root),true);
 for(const id of ids.slice(3,7))assert.equal(elements.get(id).disabled,true);
 setBtcControlsBusy(root,false);
 for(const id of ids.slice(3,7))assert.equal(elements.get(id).disabled,false);
 assert.match(elements.get('personal-btc-mobile-status').textContent,/Владение BTC подтверждено/);
 reportBtcAttempt(root,'personal-btc-attempt','');
 assert.equal(elements.get('personal-btc-attempt').hidden,true);
});

// Exercise actual registered click handlers (no wallet extension, no user keys).
test('persisted BTC controls can be clicked, lock only in flight and recover on cancellation or missing provider',async()=>{
 const ids=['personal-btc-status','personal-btc-mobile-status','personal-state-BTC','personal-btc-mobile-start','personal-btc-start','personal-btc-unisat-start','personal-btc-metamask-start','personal-btc-cancel','personal-btc-mobile-cancel','personal-proof-address-BTC','personal-btc-qr','personal-btc-open','personal-btc-attempt','personal-btc-mobile-attempt'];
 const elements=new Map(ids.map(id=>[id,{dataset:{btcPersisted:'true'},textContent:'',disabled:false,hidden:true,value:'',handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},removeAttribute(){},setAttribute(){},getContext(){return {clearRect(){}};}}]));
 const elem=id=>elements.get(id),click=id=>elem(id).handlers.click();
 const controls=ids.slice(3,7);const prevDoc=globalThis.document,prevWin=globalThis.window;
 globalThis.document={getElementById:elem};globalThis.window=new EventTarget();
 try{
  await import('./personal-proof-ui.mjs?btcRetryClickFixture');
  for(const id of controls)assert.equal(elem(id).disabled,false);
  const pending=click('personal-btc-metamask-start');
  for(const id of controls)assert.equal(elem(id).disabled,true);
  assert.equal(elem('personal-btc-cancel').hidden,false);
  click('personal-btc-cancel');await pending;
  for(const id of controls)assert.equal(elem(id).disabled,false);
  assert.match(elem('personal-btc-attempt').textContent,/отменено/);
  assert.match(elem('personal-btc-status').textContent,/Владение BTC подтверждено/);
  await click('personal-btc-unisat-start');
  assert.match(elem('personal-btc-attempt').textContent,/UniSat.*не обнаружен/);
  assert.match(elem('personal-btc-status').textContent,/Владение BTC подтверждено/);
  for(const id of controls)assert.equal(elem(id).disabled,false);
  assert.match(elem('personal-btc-mobile-status').textContent,/Владение BTC подтверждено/);
  assert.equal(elem('personal-state-BTC').textContent,'BTC Proof · владение подтверждено');
 }finally{if(prevDoc===undefined)delete globalThis.document;else globalThis.document=prevDoc;if(prevWin===undefined)delete globalThis.window;else globalThis.window=prevWin;}
});


test('failed ETH repeat preserves persisted proof and public balance on desktop and mobile',async()=>{
 const original={document:globalThis.document,window:globalThis.window};
 for(const mobile of [false,true]){
  const ids=['personal-proof-address-ETH','personal-proof-start-ETH','personal-proof-status-ETH','personal-amount-ETH','personal-state-ETH'];
  const elements=new Map(ids.map(id=>[id,{dataset:{proofPersisted:'true'},textContent:'',disabled:false,value:'',handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}}]));
  const get=id=>elements.get(id);
  get(ids[0]).value=address;get(ids[3]).textContent='0';get(ids[4]).textContent='ETH Proof · владение подтверждено';
  globalThis.document={getElementById:get};globalThis.window=new EventTarget();
  try{
   await import('./personal-proof-ui.mjs?ethRetry'+mobile);
   await get(ids[1]).handlers.click();
   assert.equal(get(ids[1]).disabled,false);
   assert.equal(get(ids[3]).textContent,'0');
   assert.match(get(ids[4]).textContent,/владение подтверждено/);
   assert.match(get(ids[2]).textContent,/сохранено.*Повторная проверка/);
   assert.match(get(ids[2]).textContent,/Trust Wallet/);
  }finally{for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
 }
});

test('MetaMask discovery retains early registration and waits for late injection without selecting other wallets',async()=>{
 const {discoverMetaMaskBitcoin,waitForMetaMaskBitcoin}=await import('./personal-proof-ui.mjs');
 const mk=name=>({name,chains:['bitcoin:mainnet'],features:{'bitcoin:connect':{connect(){}},'bitcoin:signMessage':{signMessage(){}}}});
 const target=new EventTarget(),notice=wallet=>target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>api.register(wallet)}));
 const d=discoverMetaMaskBitcoin(target);
 try{
  notice(mk('Trust Wallet'));
  const controller=new AbortController();
  assert.equal(await waitForMetaMaskBitcoin(d,controller.signal,{timeoutMs:10,intervalMs:2}),null);
  const wallet=mk('MetaMask');
  setTimeout(()=>notice(wallet),20);
  assert.equal((await waitForMetaMaskBitcoin(d,controller.signal,{timeoutMs:300,intervalMs:5})).name,'MetaMask');
  assert.equal((await waitForMetaMaskBitcoin(d,controller.signal,{timeoutMs:0})).name,'MetaMask');
  notice(mk('MetaMask'));
  assert.equal(await waitForMetaMaskBitcoin(d,controller.signal,{timeoutMs:0}),null);
  const pending=waitForMetaMaskBitcoin(d,controller.signal,{timeoutMs:500,intervalMs:50});
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
 }finally{d.close();}
});

test('official MetaMask Bitcoin SDK adapter sends exact bytes via signing-only RPC',async()=>{
 const {getBitcoinWalletStandard}=await import('@metamask/bitcoin-wallet-standard');
 const {adaptMetaMaskBitcoin}=await import('./personal-proof-ui.mjs');
 const btc='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
 const scope='bip122:000000000019d6689c085ae165831e93';
 const witness='AkcwRAIgZRfIY3p7/DoVTty6YZbWS71bc5Vct9p9Fia83eRmw2QCICK/ENGfwLtptFluMGs2KsqoNSk89pO7F29zJLUx9a/sASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=';
 const calls=[];
 const client={
  getSession:async()=>({sessionScopes:{[scope]:{accounts:[scope+':'+btc]}}}),
  createSession:async()=>{throw Error('unexpected authorization')},
  onNotification:()=>()=>{},
  invokeMethod:async req=>{calls.push(req);return {signature:witness};}
 };
 const wallet=adaptMetaMaskBitcoin(getBitcoinWalletStandard({client}),{rawMessage:true});
 const {accounts}=await wallet.features['bitcoin:connect'].connect();
 assert.equal(accounts[0].address,btc);
 const msg=new TextEncoder().encode('Hello World');
 const signed=await wallet.features['bitcoin:signMessage'].signMessage({account:accounts[0],message:msg,protocol:'bip322'});
 assert.deepEqual(Buffer.from(signed[0].signature),Buffer.from(witness,'base64'));
 assert.deepEqual(calls,[{scope,request:{method:'signMessage',params:{message:'Hello World',account:{address:btc}}}}]);
 await assert.rejects(wallet.features['bitcoin:signMessage'].signMessage({account:{address:btc},message:msg,protocol:'bip322'}),/unsupported/);
});

test('BTC cancellation releases a stalled sign call; late signature never reaches verifier',async()=>{
 const {connectDesktopBitcoin}=await import('./personal-proof-ui.mjs');
 const btc='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
 const controller=new AbortController();
 let finish,entered;const started=new Promise(resolve=>{entered=resolve;});
 let verified=0;
 const wallet={features:{'bitcoin:connect':{connect:async()=>({accounts:[{address:btc}]})},'bitcoin:signMessage':{signMessage:()=>{entered();return new Promise(resolve=>{finish=resolve;});}}}};
 const pending=connectDesktopBitcoin({wallet,address:btc,signal:controller.signal,issueChallenge:async()=>({address:btc,message:'CryptoS Wallet2027 ownership proof ONLY\nNo transaction, approval or transfer\nfixture',expiresAt:Date.now()+30000}),verifyProof:async()=>{verified++;}});
 await started;controller.abort();
 await assert.rejects(pending,{name:'AbortError'});
 finish([{signature:new Uint8Array([2,1])}]);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(verified,0);
});
test('MetaMask SDK nested errors distinguish pending, rejected and timeout without disclosing details',async()=>{
 const {btcProviderError}=await import('./personal-proof-ui.mjs');
 assert.equal(btcProviderError({cause:{code:4001,message:'private fixture'}},'sign').message,'extension_sign_rejected');
 assert.equal(btcProviderError({cause:{code:-32002}},'sign').message,'extension_pending');
 assert.equal(btcProviderError({name:'TransportTimeoutError'},'sign').message,'extension_timeout');
 assert.equal(btcProviderError({message:'private fixture'},'sign').message,'extension_sign_failed');
});

test('MetaMask mobile route uses only a fixed official dapp deeplink; desktop is unchanged',async()=>{
 const {metaMaskMobileLaunchHref}=await import('./personal-proof-ui.mjs');
 const {metaMaskMobileHint}=await import('../wallet/metamask-btc-entry.mjs');
 const android='Mozilla/5.0 (Linux; Android 15) Chrome/135';
 assert.equal(metaMaskMobileLaunchHref(android),'https://link.metamask.io/dapp/cryptos-wallet2027.onrender.com/account/wallet/personal/');
 assert.equal(metaMaskMobileLaunchHref(android+' MetaMaskMobile'),null);
 assert.equal(metaMaskMobileLaunchHref('Windows Chrome'),null);
 assert.equal(metaMaskMobileHint({navigator:{userAgent:android+' MetaMaskMobile'}}),true);
 assert.equal(metaMaskMobileHint({navigator:{userAgent:android},ethereum:{isMetaMask:true}}),true);
 assert.equal(metaMaskMobileHint({navigator:{userAgent:android},ethereum:{isMetaMask:false}}),false);
 assert.equal(metaMaskMobileHint({navigator:{userAgent:'Windows Chrome'},ethereum:{isMetaMask:true}}),false);
});

test('mobile bridge requires a real session response before exposing Bitcoin adapter (simulated transport)',async()=>{
 const {openMetaMaskBitcoin}=await import('../wallet/metamask-btc-entry.mjs');
 const previousWindow=globalThis.window,previousLocation=globalThis.location;
 const target=new EventTarget();target.navigator={userAgent:'Android MetaMaskMobile'};
 const origin='https://cryptos-wallet2027.onrender.com';
 const requests=[];
 target.addEventListener('eip6963:requestProvider',()=>target.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{rdns:'io.metamask'}}})));
 target.postMessage=(msg,destination)=>{
  requests.push(msg.data.data.method);
  assert.equal(destination,origin);
  target.dispatchEvent(new MessageEvent('message',{origin,data:{target:'metamask-inpage',data:{name:msg.data.name,data:{jsonrpc:'2.0',id:msg.data.data.id,result:{sessionScopes:{}}}}}}));
 };
 globalThis.window=target;globalThis.location={origin};
 try{
  const adapter=await openMetaMaskBitcoin({signal:new AbortController().signal});
  assert.equal(adapter.wallet.name,'MetaMask');assert.ok(requests.length>=1);assert.ok(requests.every(method=>method==='wallet_getSession'));
  await adapter.close();
 }finally{if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;if(previousLocation===undefined)delete globalThis.location;else globalThis.location=previousLocation;}
});

test('cross-device BTC sync reads same-owner server record, exact configured address only, no proof or financial writes',async()=>{
 const {syncSavedBtcProof,readSyncedBtcProof}=await import('./personal-proof-ui.mjs');
 const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
 const ids=['personal-proof-address-BTC','personal-btc-sync-status','personal-btc-status','personal-btc-mobile-status','personal-state-BTC','personal-btc-proof-note','personal-btc-metamask-start'];
 const elems=new Map(ids.map(id=>[id,{value:address,dataset:{btcPersisted:'false'},textContent:''}]));
 const root={getElementById:id=>elems.get(id)};
 const reply=rows=>async(url,opts)=>{assert.equal(url,'/api/account/wallet/personal-preview');assert.equal(opts.method,'GET');assert.equal(opts.credentials,'same-origin');assert.equal(opts.cache,'no-store');assert.equal(opts.body,undefined);return Response.json({savedWallet:{addresses:rows}});};
 const verified_at='2026-12-27T12:34:52.101Z';
 assert.equal(await readSyncedBtcProof(address,{fetcher:reply([{asset:'BTC',address:'other',verified_at}])}),null);
 assert.equal(await readSyncedBtcProof(address,{fetcher:reply([{asset:'BTC',address,verified_at:null}])}),null);
 assert.equal(await syncSavedBtcProof(root,{fetcher:reply([{asset:'BTC',address,verified_at}])}),true);
 assert.match(elems.get('personal-btc-sync-status').textContent,/BTC синхронизирован через Neon/);
 assert.equal(elems.get('personal-btc-status').dataset.btcPersisted,'true');
 assert.equal(elems.get('personal-btc-mobile-status').dataset.btcPersisted,'true');
 assert.equal(await syncSavedBtcProof(root,{fetcher:async()=>new Response('',{status:401})}),false);
 assert.match(elems.get('personal-btc-sync-status').textContent,/тот же аккаунт Google/);
 assert.equal(elems.get('personal-btc-status').dataset.btcPersisted,'true');
 assert.equal(await syncSavedBtcProof(root,{fetcher:reply([])}),false);
 assert.equal(elems.get('personal-btc-status').dataset.btcPersisted,'false');
 assert.match(elems.get('personal-btc-sync-status').textContent,/нет подтверждения/);
});
