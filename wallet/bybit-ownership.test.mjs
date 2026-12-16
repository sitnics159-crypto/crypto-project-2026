import test from 'node:test';
import assert from 'node:assert/strict';
import {bybitEthereumProvider,connectEthereumOwner} from './ethereum-connect.mjs';
import {TRON_OWNER,TRON_ORIGIN,authorizedBybitTron,signBybitOwnership} from './tron-signing.mjs';
const ETH='0x61a53b4908a5651e903ca8dc154bc615e821bcf3',SIG='0x'+'ab'.repeat(65);
const fresh=()=>['Crypto Project 2026 ownership proof','Origin: '+TRON_ORIGIN,'Network: TRON Mainnet','Address: '+TRON_OWNER,'Nonce: '+'ab'.repeat(32),'Issued At: '+Math.floor(Date.now()/1000)].join('\n');
test('Bybit ETH explicitly selects injected provider and requests only account, chain and message signature',async()=>{
 const calls=[],api=[];
 const provider={request:async arg=>{calls.push(arg);return {'eth_requestAccounts':[ETH],'eth_chainId':'0x1','personal_sign':SIG}[arg.method];}};
 const fetcher=async(path,opts)=>{api.push([path,JSON.parse(opts.body)]);return Response.json(path.endsWith('challenge')?{message:'ownership proof',expiresAt:123}:{verified:true,financialActivation:false,persisted:true,scope:'signature_only'});};
 assert.equal(bybitEthereumProvider({bybitWallet:provider,ethereum:{request(){throw Error('wrong wallet');}}}),provider);
 assert.throws(()=>bybitEthereumProvider({ethereum:provider}));
 const result=await connectEthereumOwner({provider,fetcher});
 assert.equal(result.persisted,true);
 assert.deepEqual(calls,[{method:'eth_requestAccounts'},{method:'eth_chainId'},{method:'personal_sign',params:['ownership proof',ETH]}]);
 assert.deepEqual(api,[['/api/account/ethereum/challenge',{address:ETH}],['/api/account/ethereum/verify',{address:ETH,signature:SIG}]]);
});
test('Bybit TRON requests only account and exact message signature, rejects wrong address',async()=>{
 const calls=[],message=fresh();
 const provider={tronWeb:false,request:async arg=>{calls.push(arg);provider.tronWeb={defaultAddress:{base58:TRON_OWNER}};},signMessage:async msg=>{calls.push(msg);return SIG;}};
 assert.equal(await authorizedBybitTron({bybitWallet:{tronLink:provider}}),provider);
 assert.equal(await signBybitOwnership(provider,message),SIG);
 assert.deepEqual(calls,[{method:'tron_requestAccounts'},message]);
 await assert.rejects(authorizedBybitTron({tronLink:provider}));
 provider.tronWeb.defaultAddress.base58='wrong';
 await assert.rejects(signBybitOwnership(provider,message));
 assert.equal(calls.length,2);
});
test('Bybit TRON refuses malformed challenge or changed account',async()=>{
 const provider={tronWeb:{defaultAddress:{base58:TRON_OWNER}},signMessage:async()=>{provider.tronWeb.defaultAddress.base58='wrong';return SIG;}};
 await assert.rejects(signBybitOwnership(provider,'bad'));
 await assert.rejects(signBybitOwnership(provider,fresh()));
});
