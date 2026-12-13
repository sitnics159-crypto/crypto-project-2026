import test from 'node:test';
import assert from 'node:assert/strict';
import { previewAddress } from './address-preview.mjs';
const address = '0x' + 'a'.repeat(40);
test('explicit network selection and testnet labels', () => {
  for (const [network,chainId,testnet] of [['ethereum',1,false],['sepolia',11155111,true],['shadownet',127823,true]]) {
    const p = previewAddress(network,address);
    assert.equal(p.chainId,chainId);
    assert.equal(p.testnet,testnet);
    assert.equal(p.address,address);
    assert.equal(p.mode,'read-only');
    assert.equal(p.ownershipVerified,false);
    assert.equal(Object.isFrozen(p),true);
    assert.equal(new URL(p.explorer).pathname,'/address/'+address);
  }
});
test('rejects unsupported networks, key-shaped input and URL injection', () => {
  for (const network of ['__proto__','constructor','ton','https://example.org',null]) assert.throws(()=>previewAddress(network,address));
  for (const input of ['0x'+'a'.repeat(64),'a'.repeat(64),address+'?x=1',address+'\n','word '.repeat(12),null,{},address.slice(1)]) assert.throws(()=>previewAddress('ethereum',input));
});

test('display names are defined for every supported network',()=>{
 for(const [key,name] of [['ethereum','Ethereum Mainnet'],['sepolia','Ethereum Sepolia'],['shadownet','Etherlink Shadownet']]) assert.equal(previewAddress(key,address).network,name);
});
