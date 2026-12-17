import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverTronProvider,keeperTronCapabilities,signOwnership,TRON_OWNER,TRON_ORIGIN} from './tron-signing.mjs';
function announce(root,provider,name='Keeper'){
 const event=new Event('TIP6963:announceProvider');
 Object.defineProperty(event,'detail',{value:{provider,info:{name}}});
 root.dispatchEvent(event);
}
test('Keeper announcement survives late TRON API injection and signs exact challenge',async()=>{
 const root=new EventTarget();
 const provider={request(){throw Error('Unexpected authorization');}};
 discoverTronProvider(root);
 announce(root,provider);
 assert.equal(keeperTronCapabilities(root).detected,false);
 const message='Crypto Project 2026 ownership proof\nOrigin: '+TRON_ORIGIN+'\nNetwork: TRON Mainnet\nAddress: '+TRON_OWNER+'\nNonce: '+'a'.repeat(64)+'\nIssued At: '+Math.floor(Date.now()/1000);
 const signature='0x'+'ab'.repeat(65);
 provider.tronWeb={ready:true,defaultAddress:{base58:TRON_OWNER},trx:{async signMessageV2(input){assert.equal(input,message);return signature;}}};
 assert.equal(keeperTronCapabilities(root).canSignMessage,true);
 assert.equal(await signOwnership(root,message,()=>{},{keeperOnly:true}),signature);
});
test('late Trust Wallet injection remains excluded',()=>{
 const root=new EventTarget();
 const provider={isTrustWallet:true,request(){}};
 discoverTronProvider(root);
 announce(root,provider);
 provider.tronWeb={ready:true,defaultAddress:{base58:TRON_OWNER},trx:{signMessageV2(){}}};
 assert.equal(keeperTronCapabilities(root).detected,false);
});
test('TON or EVM-only provider is not treated as TRON',()=>{
 const root=new EventTarget();
 discoverTronProvider(root);
 announce(root,{request(){}});
 assert.equal(keeperTronCapabilities(root).detected,false);
});
