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
function keeperRoot(provider,name='Keeper Wallet'){
 const root=new EventTarget();
 root.addEventListener('TIP6963:requestProvider',()=>root.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{provider,info:{name}}})));
 discoverTronProvider(root);
 return root;
}
test('Keeper probe ignores generic globals and recognizes only named candidates',()=>{
 const forbidden=()=>{throw Error('must not invoke provider');};
 const wallet={defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:forbidden}};
 const provider={tronWeb:wallet,request:forbidden};
 assert.equal(keeperTronCapabilities({tron:provider}).detected,false);
 assert.equal(keeperTronCapabilities(keeperRoot(provider,'Trust Wallet')).detected,false);
 assert.equal(keeperTronCapabilities(keeperRoot(provider)).addressMatches,true);
});
test('Keeper signing rejects generic providers without calling them',async()=>{
 const calls=[];
 const provider={tronWeb:{defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:()=>calls.push('sign')}},request:()=>calls.push('request')};
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000)));
 await assert.rejects(signOwnership({tron:provider},fresh,()=>{},{keeperOnly:true,allowAuthorization:false}));
 await assert.rejects(signOwnership(keeperRoot(provider,'Trust Wallet'),fresh,()=>{},{keeperOnly:true,allowAuthorization:false}));
 assert.deepEqual(calls,[]);
});
test('Keeper signing uses only preauthorized named provider',async()=>{
 const calls=[];
 const provider={tronWeb:{defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2:async m=>{calls.push(m);return 'ab'.repeat(65);}}},request:()=>{throw Error('must not authorize');}};
 const fresh=message.replace(/1000$/,String(Math.floor(Date.now()/1000)));
 const root=keeperRoot(provider);
 assert.equal(await signOwnership(root,fresh,()=>{},{keeperOnly:true,allowAuthorization:false}),'0x'+'ab'.repeat(65));
 assert.deepEqual(calls,[fresh]);
 provider.tronWeb=false;
 await assert.rejects(signOwnership(root,fresh,()=>{},{keeperOnly:true,allowAuthorization:false}));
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
 const announce=provider=>root.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{provider}}));
 root.addEventListener('TIP6963:requestProvider',()=>announce(first));
 discoverTronProvider(root);
 assert.equal(keeperTronCapabilities(root).addressMatches,false);
 assert.equal(await authorizedTronWeb(root),first.tronWeb);
 announce({...first});
 assert.equal(keeperTronCapabilities(root).detected,false);
 await assert.rejects(authorizedTronWeb(root),/API не обнаружен/);
 assert.deepEqual(calls,[]);
});

import {keeperTronAccountState,requestKeeperTronAccounts} from './tron-signing.mjs';
test('Keeper flow does not invoke generic modern, legacy, or Trust Wallet authorization',async()=>{
 const calls=[];
 const request=async method=>{calls.push(method);throw Error('must never be called');};
 for(const root of [
  {tron:{isTronLink:true,tronWeb:false,request}},
  {tronLink:{tronWeb:{defaultAddress:{}},request}},
  {tron:{isTrustWallet:true,request}},
  {trustwallet:{tronLink:{request}}}
 ]){
  assert.equal(keeperTronAccountState(root).canRequest,false);
  await assert.rejects(requestKeeperTronAccounts(root),/Автоматическое подключение TRON заблокировано/);
 }
 assert.deepEqual(calls,[]);
});
test('preauthorized account can be checked passively; mismatched address stays unconfirmed',async()=>{
 const request=()=>{throw Error('must never request');};
 for(const address of [TRON_OWNER,OKX_TRON_CONNECT_ADDRESS]){
  const result=await requestKeeperTronAccounts(keeperRoot({tronWeb:{defaultAddress:{base58:address}},request}));
  assert.equal(result.addressMatches,address===TRON_OWNER);
 }
});
test('QR/direct-link signing never requests another wallet account when authorization is disabled',async()=>{
 const calls=[];
 const root={tron:{isTronLink:true,tronWeb:false,request:async method=>{calls.push(method);return [TRON_OWNER];}}};
 await assert.rejects(authorizedTronWeb(root,{allowAuthorization:false}),/Автоматическое открытие другого кошелька заблокировано/);
 assert.deepEqual(calls,[]);
});

import {validatedTronQrUrl} from './tron-signing.mjs';
test('TRON QR and direct link contain the same exact unexpired first-party challenge',()=>{
 const link=mobileSignUrl(message,now);
 assert.equal(validatedTronQrUrl(link,now),link);
 assert.throws(()=>validatedTronQrUrl(link,now+300));
 assert.throws(()=>validatedTronQrUrl(link.replace(TRON_ORIGIN,'https://example.com'),now));
 assert.throws(()=>validatedTronQrUrl(link.replace('tron-sign.html','other.html'),now));
 assert.throws(()=>validatedTronQrUrl(link.replace('#','?x=1#'),now));
 assert.throws(()=>validatedTronQrUrl(link.replace(TRON_OWNER,'TWkj6SsMfWTaLiitTUEfjK2hjzJEAQfwnS'),now));
});

import {handoffCode} from './tron-signing.mjs';
test('direct signing link automatically recovers the exact 16-character handoff code',()=>{
 const link=new URL(mobileSignUrl(message,now));
 assert.equal(handoffCode(readMobileChallenge(link.hash,now),now),'ab'.repeat(8));
 assert.throws(()=>handoffCode(message,1300));
 assert.throws(()=>handoffCode(message.replace(TRON_OWNER,'other'),now));
});
