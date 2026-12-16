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
