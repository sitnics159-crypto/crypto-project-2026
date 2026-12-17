import test from 'node:test';
import assert from 'node:assert/strict';
import {TRON_OWNER,TRON_ORIGIN,challengeExpiry,mobileSignUrl,tronLinkDeepLink,readMobileChallenge,normalizeSignature,hasTronSignatureFormat,authorizedTronWeb,signOwnership} from './tron-signing.mjs';
const now=1000;
const message='Crypto Project 2026 ownership proof\nOrigin: '+TRON_ORIGIN+'\nNetwork: TRON Mainnet\nAddress: '+TRON_OWNER+'\nNonce: '+'ab'.repeat(32)+'\nIssued At: '+now;
test('mobile URL carries only an exact, unexpired ownership message in fragment',()=>{
 const url=new URL(mobileSignUrl(message,now));
 assert.equal(url.origin,TRON_ORIGIN);assert.equal(url.pathname,'/account/wallet/tron-sign.html');assert.equal(url.search,'');
 assert.equal(readMobileChallenge(url.hash,now),message);assert.equal(challengeExpiry(message,now),1300);
 const deep=new URL(tronLinkDeepLink(url.href));
 assert.equal(deep.protocol,'tronlinkoutside:');assert.deepEqual(JSON.parse(deep.searchParams.get('param')),{url:url.href,action:'open',protocol:'TronLink',version:'1.0'});
 assert.throws(()=>challengeExpiry(message,1300));assert.throws(()=>challengeExpiry(message.replace('ownership proof','transfer'),now));assert.throws(()=>challengeExpiry(message.replace(TRON_OWNER,'wrong'),now));assert.throws(()=>challengeExpiry(message+'\nextra',now));
});
test('modern and legacy providers authorize only the intended account',async()=>{
 const calls=[],wallet={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>{}}};
 const modern={isTronLink:true,tronWeb:false,request:async arg=>{calls.push(arg);modern.tronWeb=wallet;}};
 assert.equal(await authorizedTronWeb({tron:modern}),wallet);
 const legacy={request:async arg=>{calls.push(arg);legacy.tronWeb=wallet;}};
 assert.equal(await authorizedTronWeb({tronLink:legacy}),wallet);
 assert.deepEqual(calls,[{method:'eth_requestAccounts'},{method:'tron_requestAccounts'}]);
 assert.equal(await authorizedTronWeb({tronWeb:wallet}),wallet);
 await assert.rejects(authorizedTronWeb({tronWeb:{...wallet,defaultAddress:{base58:'wrong'}}}));
 await assert.rejects(authorizedTronWeb({}));
});
test('signing calls only signMessageV2 with exact fresh message and rejects unexpected output',async()=>{
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000))),signature='ab'.repeat(65);
 let signed;const w={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:async m=>{signed=m;return signature;}}};
 assert.equal(await signOwnership({tronWeb:w},fresh),'0x'+signature);assert.equal(signed,fresh);
 assert.throws(()=>normalizeSignature('not a signature'));
 await assert.rejects(signOwnership({tronWeb:w},message));
});

test('manual signature guard rejects empty text, address and link before server submission',()=>{
 for(const bad of ['', ' ', TRON_OWNER, 'https://example.invalid', '0x123', 'zz'.repeat(65)])assert.equal(hasTronSignatureFormat(bad),false);
 assert.equal(hasTronSignatureFormat('ab'.repeat(65)),true);
 assert.equal(hasTronSignatureFormat('0x'+'ab'.repeat(65)),true);
 assert.equal(hasTronSignatureFormat('  0x'+'ab'.repeat(65)+'  '),true);
});

import {connectOkxTron,OKX_TRON_CONNECT_ADDRESS} from './tron-signing.mjs';
test('OKX connection requests only public account and exact new address; no signing',async()=>{
 const calls=[];const wallet={request:async arg=>{calls.push(arg);},tronWeb:{defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS}}};
 assert.equal(await connectOkxTron({okxwallet:{tronLink:wallet}}),OKX_TRON_CONNECT_ADDRESS);
 assert.deepEqual(calls,[{method:'tron_requestAccounts'}]);
 wallet.tronWeb.defaultAddress.base58=TRON_OWNER;
 await assert.rejects(connectOkxTron({okxwallet:{tronLink:wallet}}),/не предоставил указанный адрес/);
 await assert.rejects(connectOkxTron({tronLink:wallet}),/не обнаружен/);
 wallet.request=async()=>{throw {code:4001};};
 await assert.rejects(connectOkxTron({okxwallet:{tronLink:wallet}}),/отклонено/);
});

import {okxMobileAccount,okxMobileLink} from './tron-signing.mjs';
test('mobile connection validates the requested TRON mainnet account and rejects other accounts/networks',()=>{
 const session=accounts=>({namespaces:{tron:{accounts}}});
 assert.equal(okxMobileAccount(session(['tron:mainnet:'+OKX_TRON_CONNECT_ADDRESS])),OKX_TRON_CONNECT_ADDRESS);
 for(const accounts of [[],['tron:mainnet:'+TRON_OWNER],['tron:testnet:'+OKX_TRON_CONNECT_ADDRESS]])assert.throws(()=>okxMobileAccount(session(accounts)));
});
test('mobile link only accepts OKX SDK HTTPS connection endpoints',()=>{
 assert.equal(okxMobileLink('https://web3.okx.com/ul/connect?topic=abc'),'https://web3.okx.com/ul/connect?topic=abc');
 for(const url of ['https://web3.okx.com.evil.test/ul/connect?topic=abc','https://web3.okx.com/ul/connect','javascript:alert(1)','https://web3.okx.com/other?topic=abc'])assert.throws(()=>okxMobileLink(url));
});

test('already-authorized OKX WebView reuses the exact selected account instead of prompting again',async()=>{
 let calls=0;
 const provider={ready:true,request:()=>{calls++;throw Error('must not prompt');},tronWeb:{defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS}}};
 assert.equal(await connectOkxTron({okxwallet:{tronLink:provider}}),OKX_TRON_CONNECT_ADDRESS);
 assert.equal(calls,0);
 provider.tronWeb.defaultAddress.base58=TRON_OWNER;
 await assert.rejects(connectOkxTron({okxwallet:{tronLink:provider}}),/не предоставил указанный адрес/);
 assert.equal(calls,0);
});
test('OKX status 200 may precede native account injection; wait without a second request',async()=>{
 let calls=0;
 const provider={ready:false,request:async()=>{calls++;setTimeout(()=>{provider.ready=true;provider.tronWeb={defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS}};},10);return {code:200};}};
 assert.equal(await connectOkxTron({okxwallet:{tronLink:provider}},{addressWaitMs:100,pollMs:2}),OKX_TRON_CONNECT_ADDRESS);
 assert.equal(calls,1);
});
test('OKX 4000 is pending, not approval; 4001 response is refusal even with a stale address',async()=>{
 const provider={ready:false,request:async()=>({code:4000}),tronWeb:{defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS}}};
 const root={okxwallet:{tronLink:provider}};
 await assert.rejects(connectOkxTron(root,{timeoutMs:10,pollMs:2}),/4000/);
 provider.request=async()=>({code:4001});
 await assert.rejects(connectOkxTron(root),/отклонено/);
 provider.request=async()=>{throw {code:4000};};
 setTimeout(()=>{provider.ready=true;},10);
 assert.equal(await connectOkxTron(root,{timeoutMs:100,pollMs:2}),OKX_TRON_CONNECT_ADDRESS);
});
test('timeout releases the page and another click never duplicates an outstanding native request',async()=>{
 let calls=0,finish;
 const provider={ready:false,request:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}};
 const root={okxwallet:{tronLink:provider}};
 await assert.rejects(connectOkxTron(root,{timeoutMs:10,pollMs:2}),/не ответил вовремя/);
 const next=connectOkxTron(root,{timeoutMs:100,pollMs:2});
 assert.equal(calls,1);
 provider.ready=true;provider.tronWeb={defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS}};finish({code:200});
 assert.equal(await next,OKX_TRON_CONNECT_ADDRESS);
 assert.equal(calls,1);
});

import {keeperTronCapabilities,waitKeeperTronCapabilities,discoverTronProvider} from './tron-signing.mjs';
test('Keeper candidate is the selected ownership address; OKX remains separate',()=>{
 assert.equal(TRON_OWNER,'TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E');
 assert.notEqual(TRON_OWNER,OKX_TRON_CONNECT_ADDRESS);
});
const announce=(root,provider,name='Keeper Wallet')=>root.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{provider,info:{name}}}));
function keeperRoot(provider,name='Keeper Wallet'){
 const root=new EventTarget();
 root.addEventListener('TIP6963:requestProvider',()=>announce(root,provider,name));
 discoverTronProvider(root);
 return root;
}
test('Keeper compatibility is a passive capability check, not proof or a signing request',()=>{
 const forbidden=()=>{throw Error('must not invoke provider');};
 assert.deepEqual(keeperTronCapabilities({}),{detected:false,addressMatches:false,canSignMessage:false,needsAuthorization:false,addressAvailable:false});
 const wallet={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:forbidden}};
 const root=keeperRoot({tronWeb:wallet,request:forbidden});
 assert.deepEqual(keeperTronCapabilities(root),{detected:true,addressMatches:true,canSignMessage:true,needsAuthorization:false,addressAvailable:true});
 wallet.defaultAddress.base58=OKX_TRON_CONNECT_ADDRESS;
 assert.equal(keeperTronCapabilities(root).addressMatches,false);
 delete wallet.trx.signMessageV2;
 assert.equal(keeperTronCapabilities(root).canSignMessage,false);
});
test('unapproved Keeper announcement is detected without invoking any wallet request',async()=>{
 const calls=[];
 const wallet={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>{throw Error('must not sign');}}};
 const provider={tronWeb:false,request:async args=>{calls.push(args);setTimeout(()=>{provider.tronWeb=wallet;},10);return [TRON_OWNER];}};
 const root=keeperRoot(provider);root.tronWeb=wallet;
 assert.deepEqual(keeperTronCapabilities(root),{detected:true,addressMatches:false,canSignMessage:false,needsAuthorization:true,addressAvailable:false});
 assert.deepEqual(calls,[]);
 assert.equal(await authorizedTronWeb(root,{keeperOnly:true}),wallet);
 assert.deepEqual(calls,[{method:'eth_requestAccounts'}]);
});
test('late WebView announcement is detected passively',async()=>{
 const root=new EventTarget();
 const provider={tronWeb:false,request:()=>{throw Error('probe must not request');}};
 setTimeout(()=>root.addEventListener('TIP6963:requestProvider',()=>announce(root,provider)),10);
 assert.equal((await waitKeeperTronCapabilities(root,{timeoutMs:100,pollMs:2})).needsAuthorization,true);
});
test('native rejection and pending timeout never use a stale global address',async()=>{
 const stale={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>{throw Error('must not sign');}}};
 const provider={tronWeb:false,request:async()=>({code:4001})};
 const root={tron:provider,tronWeb:stale};
 await assert.rejects(authorizedTronWeb(root),/отклонено/);
 let calls=0,resolve;
 provider.request=()=>{calls++;return new Promise(r=>{resolve=r;});};
 await assert.rejects(authorizedTronWeb(root,{timeoutMs:10}),/не ответил/);
 const next=authorizedTronWeb(root,{timeoutMs:100});assert.equal(calls,1);
 provider.tronWeb=stale;resolve([TRON_OWNER]);assert.equal(await next,stale);
});
test('signing rejects provider replacement and never signs for mismatched account',async()=>{
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000)));
 let calls=0;
 const wallet={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:async()=>{calls++;root.tron.tronWeb={defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS}};return 'ab'.repeat(65);}}};
 const root={tron:{isTronLink:true,tronWeb:wallet}};
 await assert.rejects(signOwnership(root,fresh),/изменился/);
 await assert.rejects(signOwnership(root,fresh),/Выберите указанный адрес/);
 assert.equal(calls,1);
});

test('TIP-6963 discovers a single standard provider without connecting and refuses ambiguous providers',async()=>{
 const root=new EventTarget(),calls=[];
 const first={tronWeb:{defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>{}}},request:()=>calls.push('request')};
 const emit=provider=>announce(root,provider);
 root.addEventListener('TIP6963:requestProvider',()=>emit(first));
 discoverTronProvider(root);
 assert.equal(keeperTronCapabilities(root).addressMatches,true);
 assert.equal(await authorizedTronWeb(root),first.tronWeb);
 emit({...first});
 assert.equal(keeperTronCapabilities(root).detected,false);
 await assert.rejects(authorizedTronWeb(root),/API не обнаружен/);
 assert.deepEqual(calls,[]);
});

import {keeperTronAccountState,requestKeeperTronAccounts} from './tron-signing.mjs';
test('mobile TRON account permission requests only the recognized account method and waits for injection',async()=>{
 const calls=[];
 const provider={isTronLink:true,tronWeb:false,request:async request=>{
  calls.push(request);
  setTimeout(()=>{provider.tronWeb={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>{throw Error('must not sign');}}};},5);
  return [TRON_OWNER];
 }};
 const root=keeperRoot(provider);
 assert.equal(keeperTronAccountState(root).hasAddress,false);
 const result=await requestKeeperTronAccounts(root,{addressWaitMs:100,pollMs:5});
 assert.equal(result.addressMatches,true);
 assert.equal(result.canSignMessage,true);
 assert.deepEqual(calls,[{method:'eth_requestAccounts'}]);
});
test('Keeper never invokes an unlabelled legacy API or a Trust Wallet announcement',async()=>{
 let calls=0;
 const provider={tronWeb:false,request:()=>{calls++;throw Error('must not invoke');}};
 const root=keeperRoot(provider,'Trust Wallet');root.tron=provider;root.tronLink=provider;
 root.tronWeb={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>{calls++;}}};
 assert.equal(keeperTronAccountState(root).detected,false);
 await assert.rejects(requestKeeperTronAccounts(root),/API подключения TRON недоступен/);
 await assert.rejects(signOwnership(root,message.replace(/1000$/,String(Math.floor(Date.now()/1000))),()=>{},{keeperOnly:true}),/Сначала разрешите/);
 await assert.rejects(requestKeeperTronAccounts({tronLink:provider}),/API подключения TRON недоступен/);
 assert.equal(calls,0);
});
test('mobile request denial stays unconfirmed',async()=>{
 await assert.rejects(requestKeeperTronAccounts(keeperRoot({tronWeb:false,request:async()=>{throw {code:4001};}})),/отклонён владельцем/);
});
test('Keeper wins over competing Trust globals; only exact message signature is requested',async()=>{
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000))),calls=[];
 const trust={tronWeb:false,request:()=>{calls.push('trust request');throw Error('wrong wallet');}};
 const keeper={tronWeb:false,request:async arg=>{
  calls.push(arg);
  keeper.tronWeb={defaultAddress:{base58:TRON_OWNER},trx:{
   signMessageV2:async text=>{calls.push(text);return 'ab'.repeat(65);},
   sign:()=>{throw Error('transaction signing forbidden');},
   sendTransaction:()=>{throw Error('transaction forbidden');}
  }};
  return [TRON_OWNER];
 }};
 const root=keeperRoot(keeper);root.tron=trust;root.tronLink=trust;
 announce(root,trust,'Trust Wallet');
 await assert.rejects(signOwnership(root,fresh,()=>{},{keeperOnly:true}),/Сначала разрешите/);
 assert.deepEqual(calls,[]);
 assert.equal((await requestKeeperTronAccounts(root)).canSignMessage,true);
 assert.deepEqual(calls,[{method:'eth_requestAccounts'}]);
 assert.equal(await signOwnership(root,fresh,()=>{},{keeperOnly:true}),'0x'+'ab'.repeat(65));
 assert.deepEqual(calls,[{method:'eth_requestAccounts'},fresh]);
});
test('ambiguous Keeper announcements, conflicting names and Trust flags fail closed',async()=>{
 const make=()=>({tronWeb:false,request:()=>{throw Error('must not invoke');}});
 const first=make(), root=keeperRoot(first);
 announce(root,make(),'Keeper');
 assert.equal(keeperTronAccountState(root).detected,false);
 await assert.rejects(requestKeeperTronAccounts(root),/API подключения TRON недоступен/);
 const conflicting=keeperRoot(first);announce(conflicting,first,'Trust Wallet');
 await assert.rejects(requestKeeperTronAccounts(conflicting),/API подключения TRON недоступен/);
 const flagged=keeperRoot({...make(),isTrust:true});
 await assert.rejects(requestKeeperTronAccounts(flagged),/API подключения TRON недоступен/);
});
test('Keeper requires exact address and signMessageV2, never falls back to legacy signing',async()=>{
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000)));
 const wallet={defaultAddress:{base58:OKX_TRON_CONNECT_ADDRESS},trx:{signMessage:()=>{throw Error('legacy signing forbidden');}}};
 const root=keeperRoot({tronWeb:wallet,request:()=>{throw Error('must not prompt');}});
 assert.equal((await requestKeeperTronAccounts(root)).addressMatches,false);
 await assert.rejects(signOwnership(root,fresh,()=>{},{keeperOnly:true}),/Выберите указанный адрес/);
 wallet.defaultAddress.base58=TRON_OWNER;
 await assert.rejects(signOwnership(root,fresh,()=>{},{keeperOnly:true}),/TIP-191/);
});
test('Keeper fails closed when another candidate appears during signing',async()=>{
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000)));
 const provider={tronWeb:{defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:async()=>{
  announce(root,{...provider},'Keeper');
  return 'ab'.repeat(65);
 }}},request:()=>{throw Error('must not prompt');}};
 const root=keeperRoot(provider);
 await assert.rejects(signOwnership(root,fresh,()=>{},{keeperOnly:true}),/изменился/);
});
test('successful permission without address is not treated as a connection',async()=>{
 const root=keeperRoot({tronWeb:false,request:async()=>({code:200})});
 await assert.rejects(requestKeeperTronAccounts(root,{addressWaitMs:10,pollMs:2}),/не предоставил адрес/);
});
